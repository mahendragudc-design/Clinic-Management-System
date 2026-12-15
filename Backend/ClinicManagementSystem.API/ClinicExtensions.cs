using System.Security.Claims;
using System.Text.RegularExpressions;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

static partial class ClinicRecords
{
    private record MedicineEntry(string? Name, string? Strength, int MinimumStock);
    private record ReceiptEntry(Guid RequestId, Guid MedicineId, string? Batch, string? Supplier, DateOnly Expiry, int Quantity, decimal UnitCost, Guid? SupplierId);
    private record SupplierEntry(string? Name, string? Contact, string? Mobile, string? Email, string? Address, string? TaxNumber, bool Active = true, byte[]? Version = null);
    private record DispenseEntry(Guid RequestId, Guid ItemId, int Quantity);
    private record MessagePreview(string Mobile, string Text);
    private record CommunicationEntry(string Kind, bool Consent, MessagePreview Preview);

    private static DateOnly LocalDay() => DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330));

    private static void MapClinicExtensions(this RouteGroupBuilder api)
    {
        var pharmacy = api.MapGroup("/pharmacy").RequireAuthorization(policy => policy.RequireRole("Clinic Admin", "Pharmacist"));
        pharmacy.MapGet("/medicines", async (string? search, string? filter, int? page, ClinicDb db, CancellationToken ct) =>
        {
            var q = db.Set<MedicineStock>().AsNoTracking();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim();
                if (term.Length > 100) return Results.BadRequest();
                q = q.Where(m => m.Name.Contains(term) || m.Strength.Contains(term));
            }
            var today = LocalDay();
            var soon = today.AddDays(30);
            var receipts = db.Set<StockReceipt>().Select(r => new { r.MedicineId, r.Expiry,
                Quantity = r.Quantity - (db.Set<StockDispense>().Where(d => d.StockReceiptId == r.Id).Sum(d => (int?)d.Quantity) ?? 0) });
            var stocks = q.Select(m => new { m.Id, m.Name, m.Strength, m.MinimumStock,
                available = receipts.Where(r => r.MedicineId == m.Id && r.Expiry >= today).Sum(r => (long?)r.Quantity) ?? 0,
                expiring = receipts.Any(r => r.MedicineId == m.Id && r.Quantity > 0 && r.Expiry >= today && r.Expiry <= soon),
                expired = receipts.Any(r => r.MedicineId == m.Id && r.Quantity > 0 && r.Expiry < today) });
            var stats = new {
                total = await q.CountAsync(ct),
                available = await receipts.Where(r => r.Expiry >= today && q.Any(m => m.Id == r.MedicineId)).SumAsync(r => (long?)r.Quantity, ct) ?? 0,
                low = await stocks.CountAsync(m => m.available > 0 && m.available <= m.MinimumStock, ct),
                outOfStock = await stocks.CountAsync(m => m.available == 0, ct),
                expiring = await stocks.CountAsync(m => m.expiring, ct),
                expired = await stocks.CountAsync(m => m.expired, ct),
            };
            var filtered = filter switch {
                "available" => stocks.Where(m => m.available > 0),
                "low" => stocks.Where(m => m.available > 0 && m.available <= m.MinimumStock),
                "outOfStock" => stocks.Where(m => m.available == 0),
                "expiring" => stocks.Where(m => m.expiring),
                "expired" => stocks.Where(m => m.expired),
                _ => stocks,
            };
            var count = await filtered.CountAsync(ct);
            var index = Math.Clamp(page ?? 1, 1, Math.Max(1, (int)Math.Ceiling(count / 10d)));
            var rows = await filtered.OrderBy(m => m.Name).ThenBy(m => m.Id).Skip((index - 1) * 10).Take(10)
                .ToListAsync(ct);
            return Results.Ok(new { rows, count, page = index, stats });
        });
        pharmacy.MapPost("/medicines", async (MedicineEntry i, ClinicDb db, CancellationToken ct) =>
        {
            if (!Text(i.Name, 140) || i.Strength?.Length > 80 || i.MinimumStock is < 0 or > 1000000)
                return Bad("Enter a medicine name and valid minimum stock.");
            var m = new MedicineStock { ClinicId = db.CurrentClinicId!.Value, Name = i.Name!.Trim(), Strength = i.Strength?.Trim() ?? "", MinimumStock = i.MinimumStock };
            db.Add(m);
            try { await db.SaveChangesAsync(ct); }
            catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
            { return Results.Conflict(new { error = "This medicine and strength already exist." }); }
            return Results.Created("/api/pharmacy/medicines", new { m.Id });
        }).RequireAuthorization("Admin");
        pharmacy.MapGet("/receipts", async (Guid medicineId, int? page, ClinicDb db, CancellationToken ct) =>
        {
            var q = db.Set<StockReceipt>().Where(r => r.MedicineId == medicineId);
            var count = await q.CountAsync(ct);
            var index = Math.Clamp(page ?? 1, 1, Math.Max(1, (int)Math.Ceiling(count / 10d)));
            var rows = await q.OrderByDescending(r => r.ReceivedAt).ThenBy(r => r.Id).Skip((index - 1) * 10).Take(10).ToListAsync(ct);
            return Results.Ok(new { rows, count, page = index });
        }).RequireAuthorization("Admin");
        pharmacy.MapPost("/receipts", RecordStockReceipt).RequireAuthorization("Admin");
        pharmacy.MapGet("/suppliers", async (string? search, bool? active, int? page, ClinicDb db, CancellationToken ct) =>
        {
            var q = db.Set<PharmacySupplier>().AsNoTracking();
            if (active == true) q = q.Where(s => s.Active);
            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim();
                if (term.Length > 100) return Results.BadRequest();
                q = q.Where(s => s.Name.Contains(term));
            }
            var count = await q.CountAsync(ct);
            var index = Math.Clamp(page ?? 1, 1, Math.Max(1, (int)Math.Ceiling(count / 10d)));
            return Results.Ok(new { count, page = index, rows = await q.OrderBy(s => s.Name).ThenBy(s => s.Id)
                .Skip((index - 1) * 10).Take(10).Select(s => new { s.Id, s.Name, s.Contact, s.Mobile, s.Email, s.Address, s.TaxNumber, s.Active, s.Version }).ToListAsync(ct) });
        }).RequireAuthorization("Admin");
        pharmacy.MapPost("/suppliers", (SupplierEntry i, ClinicDb db, ClaimsPrincipal user, CancellationToken ct) =>
            SaveSupplier(null, i, db, user, ct)).RequireAuthorization("Admin");
        pharmacy.MapPut("/suppliers/{id:guid}", (Guid id, SupplierEntry i, ClinicDb db, ClaimsPrincipal user, CancellationToken ct) =>
            SaveSupplier(id, i, db, user, ct)).RequireAuthorization("Admin");
        pharmacy.MapGet("/stock-report", async (ClinicDb db, CancellationToken ct) =>
        {
            var q = from receipt in db.Set<StockReceipt>()
                    join medicine in db.Set<MedicineStock>() on receipt.MedicineId equals medicine.Id
                    orderby medicine.Name, medicine.Strength, receipt.Expiry, receipt.Id
                    select new { medicine.Name, medicine.Strength, receipt.Batch, receipt.Supplier,
                        receipt.Expiry, quantity = receipt.Quantity - (db.Set<StockDispense>().Where(d => d.StockReceiptId == receipt.Id).Sum(d => (int?)d.Quantity) ?? 0), receipt.UnitCost };
            var rows = await q.Take(1001).ToListAsync(ct);
            return rows.Count > 1000 ? Bad("The stock report exceeds the 1,000 row export limit.") : Results.Ok(rows);
        }).RequireAuthorization("Admin");
        api.MapGet("/prescriptions/stock-options", async (string? search, ClinicDb db, CancellationToken ct) =>
        {
            var term = search?.Trim() ?? "";
            if (term.Length is < 2 or > 100) return Results.Ok(Array.Empty<object>());
            var today = LocalDay();
            return Results.Ok(await db.Set<MedicineStock>().Where(m => m.Name.Contains(term)).OrderBy(m => m.Name).ThenBy(m => m.Id).Take(20)
                .Select(m => new { m.Id, m.Name, m.Strength, m.MinimumStock,
                    available = db.Set<StockReceipt>().Where(r => r.MedicineId == m.Id && r.Expiry >= today)
                        .Sum(r => (int?)(r.Quantity - (db.Set<StockDispense>().Where(d => d.StockReceiptId == r.Id).Sum(d => (int?)d.Quantity) ?? 0))) ?? 0 })
                .ToListAsync(ct));
        }).RequireAuthorization("Clinical");
        pharmacy.MapGet("/dispensing", async (int? page, ClinicDb db, CancellationToken ct) =>
        {
            var query = from rx in db.Prescriptions
                        join patient in db.Patients on rx.PatientId equals patient.Id
                        from item in rx.Items
                        where item.StockMedicineId != null
                        select new { item.Id, prescriptionId = rx.Id, patient = patient.FirstName + " " + patient.LastName,
                            rx.DoctorName, rx.IssuedAt, item.Medicine, item.Quantity,
                            dispensed = db.Set<StockDispense>().Where(d => d.PrescriptionItemId == item.Id).Sum(d => (int?)d.Quantity) ?? 0 };
            var count = await query.CountAsync(ct);
            var index = Math.Clamp(page ?? 1, 1, Math.Max(1, (int)Math.Ceiling(count / 10d)));
            return Results.Ok(new { count, page = index, rows = await query.OrderByDescending(x => x.IssuedAt)
                .ThenBy(x => x.Id).Skip((index - 1)*10).Take(10).ToListAsync(ct) });
        });
        pharmacy.MapPost("/dispensing", Dispense);

        var communication = api.MapGroup("/communications").RequireAuthorization("Registry");
        communication.MapGet("/appointments/{id:guid}", async (Guid id, string? kind, ClinicDb db, CancellationToken ct) =>
            await AppointmentMessage(id, kind ?? "confirmation", db, ct) is { } message ? Results.Ok(message) : Results.NotFound());
        communication.MapPost("/appointments/{id:guid}/opened", async (Guid id, CommunicationEntry input, ClinicDb db, ClaimsPrincipal user, CancellationToken ct) =>
        {
            if (!input.Consent) return Bad("Confirm that the patient agreed to WhatsApp communication.");
            var latest = await AppointmentMessage(id, input.Kind, db, ct);
            if (latest == null || latest != input.Preview)
                return Results.Conflict(new { error = "Appointment details changed. Review a new preview." });
            var log = new AppointmentCommunication { ClinicId = db.CurrentClinicId!.Value, AppointmentId = id,
                Kind = input.Kind, InitiatedBy = user.FindFirstValue("sub")!, OpenedAt = DateTimeOffset.UtcNow };
            db.Add(log);
            await db.SaveChangesAsync(ct);
            return Results.Ok(new { log.Id });
        });
        communication.MapGet("/history", async (int? page, ClinicDb db, CancellationToken ct) =>
        {
            var q = from log in db.Set<AppointmentCommunication>()
                    join a in db.Appointments on log.AppointmentId equals a.Id
                    join p in db.Patients on a.PatientId equals p.Id
                    select new { log.Id, log.AppointmentId, log.Kind, log.OpenedAt, log.ConfirmedAt, log.InitiatedBy,
                        patient = p.FirstName + " " + p.LastName };
            var count = await q.CountAsync(ct);
            var index = Math.Clamp(page ?? 1, 1, Math.Max(1, (int)Math.Ceiling(count / 10d)));
            var rows = await q.OrderByDescending(x => x.OpenedAt).ThenBy(x => x.Id).Skip((index - 1) * 10).Take(10).ToListAsync(ct);
            return Results.Ok(new { rows, count, page = index });
        });
        communication.MapPost("/history/{id:guid}/confirm", async (Guid id, ClinicDb db, ClaimsPrincipal user, CancellationToken ct) =>
        {
            var now = DateTimeOffset.UtcNow;
            var actor = user.FindFirstValue("sub")!;
            var matched = await db.Set<AppointmentCommunication>().Where(row => row.Id == id && row.ConfirmedAt == null)
                .ExecuteUpdateAsync(row => row.SetProperty(x => x.ConfirmedAt, now).SetProperty(x => x.ConfirmedBy, actor), ct);
            return matched == 1 ? Results.NoContent() : Results.NotFound();
        });
    }

    private static async Task<IResult> Dispense(DispenseEntry input, ClinicDb db, ClaimsPrincipal user, CancellationToken ct)
    {
        if (input.RequestId == Guid.Empty || input.Quantity is < 1 or > 10000) return Bad("Enter a valid quantity.");
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
            if (await db.Set<StockDispense>().AnyAsync(x => x.RequestId == input.RequestId, ct)) return Results.Conflict();
            var item = await db.Prescriptions.Where(rx => db.Patients.Any(p => p.Id == rx.PatientId && !p.Archived))
                .SelectMany(rx => rx.Items).SingleOrDefaultAsync(x => x.Id == input.ItemId && x.StockMedicineId != null && x.Supplied, ct);
            if (item == null) return Results.NotFound();
            var prior = await db.Set<StockDispense>().Where(d => d.PrescriptionItemId == item.Id).SumAsync(d => (int?)d.Quantity, ct) ?? 0;
            if (input.Quantity > item.Quantity - prior) return Bad("Quantity exceeds the prescription balance.");
            var today = LocalDay();
            var batches = await db.Set<StockReceipt>().Where(r => r.MedicineId == item.StockMedicineId && r.Expiry >= today)
                .OrderBy(r => r.Expiry).ThenBy(r => r.ReceivedAt).ThenBy(r => r.Id)
                .Select(r => new { r.Id, available = r.Quantity - (db.Set<StockDispense>().Where(d => d.StockReceiptId == r.Id).Sum(d => (int?)d.Quantity) ?? 0) })
                .Where(r => r.available > 0).ToListAsync(ct);
            if (batches.Sum(b => (long)b.available) < input.Quantity) return Bad("Insufficient eligible stock.");
            var remaining = input.Quantity;
            decimal Net(int quantity) => decimal.Round((item.Quantity * item.UnitPrice - item.Discount) * quantity / item.Quantity, 2, MidpointRounding.AwayFromZero);
            foreach (var batch in batches)
            {
                var quantity = Math.Min(remaining, batch.available);
                db.Add(new StockDispense { ClinicId = db.CurrentClinicId!.Value, StockReceiptId = batch.Id,
                    PrescriptionItemId = item.Id, RequestId = input.RequestId, Quantity = quantity,
                    Amount = Net(prior + quantity) - Net(prior), At = DateTimeOffset.UtcNow, Actor = user.FindFirstValue("sub")! });
                prior += quantity;
                remaining -= quantity;
                if (remaining == 0) break;
            }
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return Results.NoContent();
        }
        catch (SqlException e) when (e.Number == 1205) { return Results.Conflict(new { error = "Stock changed. Refresh and retry." }); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 1205 })
        { return Results.Conflict(new { error = "Stock changed. Refresh and retry." }); }
    }

    private static async Task<IResult> RecordStockReceipt(ReceiptEntry i, ClinicDb db, ClaimsPrincipal user, CancellationToken ct)
    {
        if (i.RequestId == Guid.Empty || !Text(i.Batch, 64) || (i.SupplierId == null && !Text(i.Supplier, 140)) || i.Expiry < LocalDay()
            || i.Quantity is < 1 or > 1000000 || i.UnitCost is < 0 or > 1000000 || decimal.Round(i.UnitCost, 2) != i.UnitCost)
            return Bad("Enter a valid supplier, batch, future expiry, quantity and unit cost.");
        if (!await db.Set<MedicineStock>().AnyAsync(m => m.Id == i.MedicineId, ct)) return Results.NotFound();
        var supplier = i.SupplierId == null ? i.Supplier?.Trim() : await db.Set<PharmacySupplier>()
            .Where(s => s.Id == i.SupplierId && s.Active).Select(s => s.Name).SingleOrDefaultAsync(ct);
        if (supplier == null) return Bad("Choose an active supplier from this clinic.");
        var r = new StockReceipt { Id = i.RequestId, ClinicId = db.CurrentClinicId!.Value, MedicineId = i.MedicineId,
            Batch = i.Batch!.Trim(), Supplier = supplier, SupplierId = i.SupplierId, Expiry = i.Expiry, Quantity = i.Quantity,
            UnitCost = i.UnitCost, ReceivedAt = DateTimeOffset.UtcNow, Actor = user.FindFirstValue("sub")! };
        db.Add(r);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
        { return Results.Conflict(new { error = "This stock receipt was already submitted. Refresh the stock directory." }); }
        return Results.Created("/api/pharmacy/receipts", new { r.Id });
    }

    private static async Task<IResult> SaveSupplier(Guid? id, SupplierEntry i, ClinicDb db, ClaimsPrincipal user, CancellationToken ct)
    {
        if (!Text(i.Name, 140) || i.Contact?.Length > 140 || i.Mobile?.Length > 32 || i.Email?.Length > 254
            || i.Address?.Length > 500 || i.TaxNumber?.Length > 20) return Bad("Check the supplier fields.");
        var supplier = id == null ? new PharmacySupplier { ClinicId = db.CurrentClinicId!.Value }
            : await db.Set<PharmacySupplier>().SingleOrDefaultAsync(s => s.Id == id, ct);
        if (supplier == null) return Results.NotFound();
        if (id != null && (i.Version == null || !supplier.Version.SequenceEqual(i.Version))) return Results.Conflict();
        supplier.Name = i.Name!.Trim();
        supplier.Contact = i.Contact?.Trim();
        supplier.Mobile = i.Mobile?.Trim();
        supplier.Email = i.Email?.Trim();
        supplier.Address = i.Address?.Trim();
        supplier.TaxNumber = i.TaxNumber?.Trim();
        supplier.Active = i.Active;
        if (id == null) db.Add(supplier);
        db.Add(new RegistryAudit { ClinicId = supplier.ClinicId, RecordId = supplier.Id, Actor = user.FindFirstValue("sub")!,
            Action = id == null ? "Supplier added" : i.Active ? "Supplier updated" : "Supplier deactivated" });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { return Results.Conflict(); }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
        { return Results.Conflict(new { error = "This supplier already exists." }); }
        return id == null ? Results.Created("/api/pharmacy/suppliers", new { supplier.Id }) : Results.NoContent();
    }

    private static async Task<MessagePreview?> AppointmentMessage(Guid id, string? kind, ClinicDb db, CancellationToken ct)
    {
        if (kind is not ("confirmation" or "reminder" or "rescheduled" or "cancellation")) return null;
        var appointment = await AppointmentRows(db, db.Appointments.Where(a => a.Id == id)).SingleOrDefaultAsync(ct);
        if (appointment == null || (kind == "cancellation") != (appointment.Status == "Cancelled")
            || appointment.Status is "Completed" or "No Show") return null;
        var patient = await db.Patients.SingleOrDefaultAsync(p => p.Id == appointment.PatientId && !p.Archived, ct);
        var clinic = await db.Clinics.SingleAsync(c => c.Id == db.CurrentClinicId, ct);
        if (patient == null || !Regex.IsMatch(patient.Mobile, @"^\+?[0-9 ()-]+$")) return null;
        var digits = Regex.Replace(patient.Mobile, @"[^0-9]", "");
        if (!patient.Mobile.StartsWith('+') && Regex.IsMatch(digits, "^[6-9][0-9]{9}$")) digits = "91" + digits;
        if (!Regex.IsMatch(digits, "^[1-9][0-9]{10,14}$")) return null;
        var time = appointment.StartsAt.ToOffset(TimeSpan.FromMinutes(330));
        var subject = kind switch { "reminder" => "This is a reminder for your appointment.",
            "rescheduled" => "Please note the updated appointment time.", "cancellation" => "Your appointment has been cancelled.",
            _ => appointment.Status == "Confirmed" ? "Your appointment has been confirmed." : "Your appointment has been booked." };
        var lines = new List<string> { $"Hello {appointment.Patient},", "", subject, "",
            $"Clinic: {clinic.Name}", $"Doctor: {appointment.DoctorName}", $"Appointment: {time:dd MMM yyyy, h:mm tt} IST" };
        if (!string.IsNullOrWhiteSpace(clinic.Address)) lines.Add($"Address: {clinic.Address}");
        if (kind != "cancellation") lines.Add("Please arrive 10 minutes before your appointment.");
        if (!string.IsNullOrWhiteSpace(clinic.ContactMobile)) lines.Add($"For assistance, contact {clinic.ContactMobile}.");
        lines.Add($"Thank you,\n{clinic.Name}");
        return new MessagePreview(digits, string.Join("\n", lines));
    }
}
