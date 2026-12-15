using System.Security.Claims;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.EntityFrameworkCore;

static class CommonCare
{
    internal static void MapCommonCare(this RouteGroupBuilder api)
    {
        api.MapGet("/visits/{patientId:guid}/appointments",async(Guid patientId,ClinicDb db,ClaimsPrincipal user)=>await db.Appointments.Where(a=>a.PatientId==patientId && a.DoctorId==user.FindFirstValue("sub") && a.Status!="Cancelled").OrderByDescending(a=>a.StartsAt).Select(a=>new {a.Id,a.StartsAt,a.Type}).ToListAsync()).RequireAuthorization("Clinical");
        var visits = api.MapGroup("/visits").RequireAuthorization("Clinical");
        visits.MapGet("/{patientId:guid}", Visits);
        visits.MapGet("/{patientId:guid}/{visitId:guid}/revisions",async(Guid patientId,Guid visitId,ClinicDb db)=>{
            if(!await db.Consultations.AnyAsync(v=>v.Id==visitId&&v.PatientId==patientId))return Results.NotFound();
            return Results.Ok(await db.Set<RegistryAudit>().Where(a=>a.RecordId==visitId).OrderBy(a=>a.At).Select(a=>new{a.At,a.Actor,a.Action,a.PreviousRecord}).ToListAsync());
        });
        visits.MapPost("/{patientId:guid}", AddVisit);
        visits.MapPut("/{patientId:guid}/{visitId:guid}", UpdateVisit);
        api.MapPatientReports();
        var prescriptions = api.MapGroup("/prescriptions").RequireAuthorization("Clinical");
        prescriptions.MapGet("/{patientId:guid}", Prescriptions);
        prescriptions.MapPost("/{patientId:guid}", AddPrescription);

        var billing = api.MapGroup("/billing").RequireAuthorization("Admin");
        billing.MapGet("/{patientId:guid}", Bills);
        billing.MapPost("/{patientId:guid}", AddBill);
        billing.MapPost("/{billId:guid}/payments", ReceivePayment);
        api.MapGet("/reports/collections", Collections).RequireAuthorization("Admin");
    }

    private static async Task<IResult> Visits(Guid patientId, ClinicDb db, CancellationToken ct)
    {
        if (!await PatientExists(patientId, db, ct)) return Results.NotFound();
        return Results.Ok(await db.Consultations.Where(x => x.PatientId == patientId).OrderByDescending(x => x.Date)
            .ThenBy(x => x.Id).Select(x => new VisitRow(x.Id, x.Version, x.Date, x.Complaints, x.Examination,
                x.Diagnosis, x.Plan, x.FollowUp, x.Completed, x.MedicalHistory, x.DoctorNotes, x.BloodPressure, x.Temperature, x.Weight, x.Pulse,x.AppointmentId,x.Fee,
                db.Users.Where(u=>u.ClinicId==db.CurrentClinicId&&u.Id==x.DoctorId).Select(u=>u.DisplayName).FirstOrDefault())).ToListAsync(ct));
    }

    private static async Task<IResult> AddVisit(Guid patientId, VisitInput input, ClaimsPrincipal user,
        ClinicDb db, CancellationToken ct)
    {
        if(input.AppointmentId is Guid appointment && !await db.Appointments.AnyAsync(a=>a.Id==appointment && a.PatientId==patientId && a.DoctorId==user.FindFirstValue("sub") && a.Status!="Cancelled",ct)) return Bad("Choose an appointment for this patient and doctor.");
        if (input.Version is not null) return Bad("A new consultation cannot include an existing record version.");
        if (input.Completed && string.IsNullOrWhiteSpace(input.Complaints)) return Bad("Chief complaints are required to complete a consultation.");
        if (input.Completed && string.IsNullOrWhiteSpace(input.Diagnosis)) return Bad("Diagnosis is required to complete a consultation.");
        if (!ValidVisit(input, out var validationError)) return Bad(validationError);
        if (!await PatientExists(patientId, db, ct)) return Results.NotFound();
        var visit = new Consultation
        {
            ClinicId = db.CurrentClinicId!.Value, PatientId = patientId, DoctorId = user.FindFirstValue("sub")!,
            Complaints = "", Examination = "", Diagnosis = "", Plan = ""
        };
        ApplyVisit(visit, input);
        db.Consultations.Add(visit);
        db.Add(new RegistryAudit{ClinicId=visit.ClinicId,RecordId=visit.Id,Actor=visit.DoctorId,Action="Consultation created"});
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/visits/{patientId}", new { visit.Id, visit.Version });
    }

    private static async Task<IResult> UpdateVisit(Guid patientId, Guid visitId, VisitInput input,
        ClaimsPrincipal user, ClinicDb db, CancellationToken ct)
    {
        if(input.AppointmentId is Guid appointment && !await db.Appointments.AnyAsync(a=>a.Id==appointment && a.PatientId==patientId && a.DoctorId==user.FindFirstValue("sub") && a.Status!="Cancelled",ct)) return Bad("Choose an appointment for this patient and doctor.");
        if (input.Version is not { Length: 8 }) return Bad("Refresh this consultation before saving your changes.");
        if (input.Completed && string.IsNullOrWhiteSpace(input.Complaints)) return Bad("Chief complaints are required to complete a consultation.");
        if (input.Completed && string.IsNullOrWhiteSpace(input.Diagnosis)) return Bad("Diagnosis is required to complete a consultation.");
        if (!ValidVisit(input, out var validationError)) return Bad(validationError);
        var visit = await db.Consultations.SingleOrDefaultAsync(x => x.Id == visitId && x.PatientId == patientId, ct);
        if (visit is null) return Results.NotFound();
        if (visit.DoctorId != user.FindFirstValue("sub")) return Results.Forbid();
        if (visit.Completed || !visit.Version.SequenceEqual(input.Version)) return Results.Conflict();
        db.Add(new RegistryAudit{ClinicId=visit.ClinicId,RecordId=visit.Id,Actor=visit.DoctorId,Action=input.Completed?"Consultation finalized":"Consultation revised",PreviousRecord=System.Text.Json.JsonSerializer.Serialize(visit)});
        ApplyVisit(visit, input);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Results.Conflict(); }
        return Results.Ok(new { visit.Id, visit.Version });
    }

    private static bool ValidVisit(VisitInput input, out string error)
    {
        error = "Enter valid consultation details.";
        if ((input.MedicalHistory?.Length ?? 0) > 3000 || (input.DoctorNotes?.Length ?? 0) > 3000 ||
            new[] { input.Complaints, input.Examination, input.Diagnosis, input.Plan }.Any(x => x is null || x.Length > 3000))
            return false;
        if (!ValidBloodPressure(input.BloodPressure))
        {
            error = "Blood pressure must use systolic/diastolic format, for example 120/80, with systolic greater than diastolic.";
            return false;
        }
        if (!ValidVital(input.Temperature, 0, 60, 1))
        {
            error = "Temperature must be numeric from 0 to 60 °C, with up to one decimal place.";
            return false;
        }
        if (!ValidVital(input.Weight, 0.01m, 1000, 2))
        {
            error = "Weight must be numeric from 0.01 to 1000 kg, with up to two decimal places.";
            return false;
        }
        if (!ValidVital(input.Pulse, 1, 500, 0))
        {
            error = "Pulse must be a whole number from 1 to 500 bpm.";
            return false;
        }
        if (input.Fee < 0 || input.Fee > 10000000 || decimal.Round(input.Fee, 2) != input.Fee || input.Date.Year < 1900 ||
            input.Date > DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330)) || (input.FollowUp is not null && input.FollowUp < input.Date))
        {
            error = "Check the visit date, follow-up date and consultation fee.";
            return false;
        }
        if (input.BloodPressure?.Length > 20 || input.Temperature?.Length > 12 || input.Weight?.Length > 12 || input.Pulse?.Length > 12)
            return false;
        return true;
    }

    private static bool ValidBloodPressure(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        var parts = value.Trim().Split('/', StringSplitOptions.TrimEntries);
        return parts.Length == 2 && int.TryParse(parts[0], System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var systolic) &&
            int.TryParse(parts[1], System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var diastolic) &&
            systolic is >= 20 and <= 400 && diastolic is >= 10 and <= 300 && systolic > diastolic;
    }

    private static bool ValidVital(string? value, decimal min, decimal max, int decimalDigits)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        var pattern = decimalDigits switch
        {
            0 => "^[0-9]{1,3}$",
            1 => "^[0-9]{1,2}(\\.[0-9])?$",
            _ => "^[0-9]{1,3}(\\.[0-9]{1,2})?$"
        };
        var text = value.Trim();
        return System.Text.RegularExpressions.Regex.IsMatch(text, pattern) &&
            decimal.TryParse(text, System.Globalization.NumberStyles.AllowDecimalPoint, System.Globalization.CultureInfo.InvariantCulture, out var number) &&
            number >= min && number <= max;
    }

    private static void ApplyVisit(Consultation record, VisitInput input)
    {
        record.MedicalHistory = input.MedicalHistory?.Trim();
        record.DoctorNotes = input.DoctorNotes?.Trim();
        record.BloodPressure = input.BloodPressure?.Trim();
        record.Temperature = input.Temperature?.Trim();
        record.Weight = input.Weight?.Trim();
        record.Pulse = input.Pulse?.Trim();
        record.Fee=input.Fee; record.AppointmentId=input.AppointmentId;
        record.Date = input.Date;
        record.Complaints = input.Complaints.Trim();
        record.Examination = input.Examination.Trim();
        record.Diagnosis = input.Diagnosis.Trim();
        record.Plan = input.Plan.Trim();
        record.FollowUp = input.FollowUp;
        record.Completed = input.Completed;
    }

    private static async Task<IResult> Prescriptions(Guid patientId, ClinicDb db, CancellationToken ct)
    {
        if (!await PatientExists(patientId, db, ct)) return Results.NotFound();
        return Results.Ok(await db.Prescriptions.Where(x => x.PatientId == patientId).OrderByDescending(x => x.IssuedAt)
            .ThenBy(x => x.Id).Take(100).Select(x => new PrescriptionRow(x.Id, x.IssuedAt, x.DoctorName,
                x.Items.Select(i => new MedicineLine(i.Medicine, i.Strength, i.Dosage, i.Frequency, i.Duration, i.Instructions,i.Quantity,i.UnitPrice,i.Discount,i.Supplied,i.StockMedicineId))
                    .ToArray())).ToListAsync(ct));
    }

    private static async Task<IResult> AddPrescription(Guid patientId, PrescriptionInput input,
        ClaimsPrincipal principal, ClinicDb db, CancellationToken ct)
    {
        if (input.Items is not { Length: > 0 and <= 30 } || input.Items.Any(i => i is null ||
            !Text(i.Medicine, 150) || !Text(i.Dosage, 120) || !Text(i.Frequency, 120) || !Text(i.Duration, 120)
            || i.Quantity is <1 or >10000 || i.UnitPrice is <0 or >100000 || i.Discount<0 || i.Discount>i.Quantity*i.UnitPrice || decimal.Round(i.Discount,2)!=i.Discount || decimal.Round(i.UnitPrice,2)!=i.UnitPrice || i.Strength?.Length > 120 || i.Instructions?.Length > 1000))
            return Bad("Enter the medicine, dosage, frequency and duration for each item.");
        if (!await PatientExists(patientId, db, ct)) return Results.NotFound();
        var stockIds = input.Items.Where(i => i.StockMedicineId.HasValue).Select(i => i.StockMedicineId!.Value).Distinct().ToArray();
        var catalogue = await db.Set<MedicineStock>().Where(m => stockIds.Contains(m.Id)).ToDictionaryAsync(m => m.Id, ct);
        if (catalogue.Count != stockIds.Length || input.Items.Any(i => i.StockMedicineId.HasValue && !i.Supplied))
            return Bad("Select a clinic stock medicine or leave it unlinked.");
        var doctorId = principal.FindFirstValue("sub");
        var doctorName = await db.Users.Where(user => user.Id == doctorId).Select(user => user.DisplayName).SingleAsync(ct);
        var record = new Prescription
        {
            ClinicId = db.CurrentClinicId!.Value, PatientId = patientId, DoctorName = doctorName,
            Items = input.Items.Select(line => new PrescriptionItem
            {
                Quantity=line.Quantity,UnitPrice=line.UnitPrice,Discount=line.Discount,Supplied=line.Supplied, StockMedicineId=line.StockMedicineId,
                Medicine = line.StockMedicineId is Guid stockId ? catalogue[stockId].Name : line.Medicine.Trim(),
                Strength = line.StockMedicineId is Guid strengthId ? catalogue[strengthId].Strength : line.Strength?.Trim() ?? "", Dosage = line.Dosage.Trim(),
                Frequency = line.Frequency.Trim(), Duration = line.Duration.Trim(), Instructions = line.Instructions?.Trim() ?? ""
            }).ToList()
        };
        db.Prescriptions.Add(record);
        db.Add(new RegistryAudit{ClinicId=record.ClinicId,RecordId=record.Id,Actor=doctorId!,Action="Prescription finalized"});
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/prescriptions/{patientId}", new { record.Id });
    }

    private static async Task<IResult> Bills(Guid patientId, ClinicDb db, CancellationToken ct)
    {
        if (!await PatientExists(patientId, db, ct)) return Results.NotFound();
        return Results.Ok(await db.Bills.Where(x => x.PatientId == patientId && !x.Cancelled).OrderByDescending(x => x.CreatedAt)
            .ThenBy(x => x.Id).Take(100).Select(x => new BillRow(x.Id, x.CreatedAt, x.Total, x.Paid,
                x.Items.Select(i => new BillLine(i.Description, i.Amount)).ToArray())).ToListAsync(ct));
    }

    private static async Task<IResult> AddBill(Guid patientId, BillInput input, ClaimsPrincipal principal, ClinicDb db, CancellationToken ct)
    {
        if (input.Items is null || input.Items.Length>50 || (!input.IncludeClinical && input.Items.Length==0) ||
            input.Items.Any(i => i is null || !Text(i.Description, 160) || !ValidMoney(i.Amount)))
            return Bad("Enter a description and positive amount for each charge.");
        if (!await PatientExists(patientId, db, ct)) return Results.NotFound();
        if (!await db.Patients.AnyAsync(p => p.Id == patientId && !p.Archived, ct)) return Bad("Patient is archived.");
        var bill = new Bill
        {
            ClinicId = db.CurrentClinicId!.Value, PatientId = patientId, Total = input.Items.Sum(i => i.Amount),
            Items = input.Items.Select(i => new BillItem { Description = i.Description.Trim(), Amount = i.Amount }).ToList()
        };
        await using var transaction=await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable,ct);
        if(input.IncludeClinical){
            var visits=await db.Consultations.Where(v=>v.PatientId==patientId && v.Completed && v.Fee>0 && v.BilledInvoiceId==null).ToListAsync(ct);
            foreach(var v in visits){v.BilledInvoiceId=bill.Id;bill.Items.Add(new BillItem{Description=$"Consultation {v.Date:yyyy-MM-dd}",Amount=v.Fee});}
            var reports=await db.Set<PatientReport>().Where(r=>r.PatientId==patientId && r.Charge>0 && r.BilledInvoiceId==null).ToListAsync(ct);
            foreach(var r in reports){r.BilledInvoiceId=bill.Id;bill.Items.Add(new BillItem{Description=r.Name,Amount=r.Charge});}
            var prescriptions=await db.Prescriptions.Include(r=>r.Items).Where(r=>r.PatientId==patientId && r.BilledInvoiceId==null && r.Items.Any(i=>i.Supplied && i.StockMedicineId==null)).ToListAsync(ct);
            foreach(var r in prescriptions){r.BilledInvoiceId=bill.Id;foreach(var i in r.Items.Where(i=>i.Supplied && i.StockMedicineId==null))bill.Items.Add(new BillItem{Description=$"{i.Medicine} ({i.Quantity} × {i.UnitPrice:0.00}, discount {i.Discount:0.00})",Amount=i.Quantity*i.UnitPrice-i.Discount});}
        }
        if (input.IncludeClinical)
        {
            var dispenses = await (from d in db.Set<StockDispense>()
                                   join rx in db.Prescriptions on d.ClinicId equals rx.ClinicId
                                   from item in rx.Items
                                   where rx.PatientId == patientId && item.Id == d.PrescriptionItemId && d.BillId == null
                                   select new { Dispense = d, item.Medicine }).ToListAsync(ct);
            foreach (var row in dispenses)
            {
                row.Dispense.BillId = bill.Id;
                if (row.Dispense.Amount > 0)
                    bill.Items.Add(new BillItem { Description = row.Medicine + " (dispensed " + row.Dispense.Quantity + ")", Amount = row.Dispense.Amount });
            }
        }
        bill.Total=bill.Items.Sum(i=>i.Amount);
        if(input.Discount<0 || input.Discount>bill.Total || input.TaxRate is <0 or >100 || decimal.Round(input.Discount,2)!=input.Discount || decimal.Round(input.TaxRate,2)!=input.TaxRate)return Bad("Check the discount and tax rate.");
        bill.Integrated=input.IncludeClinical || input.Discount!=0 || input.TaxRate!=0;
        bill.Discount=input.Discount;bill.TaxRate=input.TaxRate;
        bill.TaxAmount=decimal.Round((bill.Total-bill.Discount)*bill.TaxRate/100,2,MidpointRounding.AwayFromZero);
        bill.Total=bill.Total-bill.Discount+bill.TaxAmount;
        if(bill.Total<=0)return Bad("No billable charges.");
        db.Add(new RegistryAudit{ClinicId=bill.ClinicId,RecordId=bill.Id,Actor=principal.FindFirstValue("sub")!,Action="Invoice issued"});
        db.Bills.Add(bill);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.Created($"/api/billing/{patientId}", new { bill.Id, bill.Total });
    }

    private static async Task<IResult> ReceivePayment(Guid billId, PaymentInput input, ClaimsPrincipal principal, ClinicDb db, CancellationToken ct)
    {
        if (!ValidMoney(input.Amount) || input.Method is not ("Cash" or "Debit Card" or "Credit Card" or "Bank Transfer"))
            return Bad("Enter a valid amount and payment method.");
        var bill = await db.Bills.SingleOrDefaultAsync(x => x.Id == billId, ct);
        if (bill is null) return Results.NotFound();
        if (bill.Cancelled) return Bad("This invoice is cancelled.");
        var reference=string.IsNullOrWhiteSpace(input.Reference)?null:input.Reference.Trim();
        if(reference?.Length>100)return Bad("Reference exceeds 100 characters.");
        if(input.RequestId.HasValue && await db.Payments.SingleOrDefaultAsync(p=>p.RequestId==input.RequestId,ct) is {} existing)
            return existing.BillId==billId && existing.Amount==input.Amount && existing.Method==input.Method && existing.Reference==reference?Results.Ok(new{existing.Id,bill.Paid}):Results.Conflict();
        if(reference!=null && await db.Payments.AnyAsync(p=>p.Reference==reference && p.Method==input.Method,ct))return Results.Conflict(new{error="Payment reference already recorded."});
        if (input.Amount > bill.Total - bill.Paid) return Bad("Payment exceeds the outstanding balance.");
        bill.Paid += input.Amount;
        var payment = new Payment { ClinicId = bill.ClinicId, BillId = billId, Amount = input.Amount, Reference=reference,RequestId=input.RequestId,Method = input.Method };
        db.Payments.Add(payment);
        db.Add(new RegistryAudit{ClinicId=bill.ClinicId,RecordId=payment.Id,Actor=principal.FindFirstValue("sub")!,Action="Payment recorded"});
        // EF writes the balance and the payment in the same transaction.
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "The balance changed. Reload before recording a payment." }); }
        catch(DbUpdateException e) when(e.InnerException is Microsoft.Data.SqlClient.SqlException {Number:2601 or 2627}){return Results.Conflict(new{error="A payment with this reference already exists."});}
        return Results.Created($"/api/billing/{bill.PatientId}", new { payment.Id, bill.Paid });
    }

    private static async Task<IResult> Collections(DateOnly? from, DateOnly? to, ClinicDb db, CancellationToken ct)
    {
        var offset = TimeSpan.FromMinutes(330);
        var today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(offset).Date);
        var first = from ?? new DateOnly(today.Year, today.Month, 1);
        var last = to ?? today;
        if (first > last || last.DayNumber - first.DayNumber > 366 || last.Year >= 9999 || first.Year < 1900)
            return Bad("Select a valid date range of at most one year.");
        var start = new DateTimeOffset(first.ToDateTime(TimeOnly.MinValue), offset);
        var end = new DateTimeOffset(last.AddDays(1).ToDateTime(TimeOnly.MinValue), offset);
        var methods = await db.Payments.Where(x => x.ReceivedAt >= start && x.ReceivedAt < end)
            .GroupBy(x => x.Method).Select(group => new {
                Method = group.Key, Amount = group.Sum(x => x.Amount), Count = group.Count()
            }).OrderBy(x => x.Method).ToListAsync(ct);
        var pending = await db.Bills.Where(b => !b.Cancelled).SumAsync(x => x.Total - x.Paid, ct);
        return Results.Ok(new { from = first, to = last, methods, collected = methods.Sum(x => x.Amount), pending });
    }

    private static Task<bool> PatientExists(Guid id, ClinicDb db, CancellationToken ct) =>
        db.Patients.AnyAsync(x => x.Id == id, ct);
    private static bool Text(string? value, int max) => !string.IsNullOrWhiteSpace(value) && value.Length <= max;
    private static bool ValidMoney(decimal value) => value is > 0 and <= 10_000_000 && decimal.Round(value, 2) == value;
    private static IResult Bad(string error) => Results.BadRequest(new { error });

    private record VisitInput(byte[]? Version, DateOnly Date, string Complaints, string Examination, string Diagnosis,
        string Plan, DateOnly? FollowUp, bool Completed, string? MedicalHistory = null, string? DoctorNotes = null, string? BloodPressure = null, string? Temperature = null, string? Weight = null, string? Pulse = null, Guid? AppointmentId = null, decimal Fee = 0);
    private record VisitRow(Guid Id, byte[] Version, DateOnly Date, string Complaints, string Examination, string Diagnosis,
        string Plan, DateOnly? FollowUp, bool Completed, string? MedicalHistory = null, string? DoctorNotes = null, string? BloodPressure = null, string? Temperature = null, string? Weight = null, string? Pulse = null, Guid? AppointmentId = null, decimal Fee = 0, string? DoctorName = null);
    private record MedicineLine(string Medicine, string Strength, string Dosage, string Frequency, string Duration, string Instructions, int Quantity=1,decimal UnitPrice=0,decimal Discount=0,bool Supplied=false,Guid? StockMedicineId=null){public decimal Total=>Quantity*UnitPrice-Discount;}
    private record PrescriptionInput(MedicineLine[] Items);
    private record PrescriptionRow(Guid Id, DateTimeOffset IssuedAt, string DoctorName, MedicineLine[] Items);
    private record BillLine(string Description, decimal Amount);
    private record BillInput(BillLine[] Items,bool IncludeClinical=false,decimal Discount=0,decimal TaxRate=0);
    private record BillRow(Guid Id, DateTimeOffset CreatedAt, decimal Total, decimal Paid, BillLine[] Items);
    private record PaymentInput(decimal Amount, string Method, Guid? RequestId=null,string? Reference=null);
}
