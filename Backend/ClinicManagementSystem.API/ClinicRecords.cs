using ClinicManagementSystem.Application;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

static partial class ClinicRecords
{
    internal static void MapClinicRecords(this WebApplication app)
    {
        var api = app.MapGroup("/api").RequireAuthorization();
        api.MapGet("/dashboard", Dashboard).RequireAuthorization("Registry");
        api.MapGet("/follow-ups", async (ClinicDb db, CancellationToken ct) =>
        {
            var today = DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(330));
            return Results.Ok(await UpcomingFollowUps(db, today, ct));
        }).RequireAuthorization("Clinical");
        api.MapGet("/patients", Patients).RequireAuthorization("Registry");
        api.MapPost("/patients", RegisterPatient).RequireAuthorization("Registry");
        api.MapGet("/patients/{id:guid}", async (Guid id, ClinicDb db, CancellationToken ct) =>
            await db.Patients.Where(p => p.Id == id).Select(PatientSummary.Projection).SingleOrDefaultAsync(ct)
                is { } patient ? Results.Ok(patient) : Results.NotFound()).RequireAuthorization("Registry");
        api.MapGet("/appointments", async (ClinicDb db, CancellationToken ct) => Results.Ok(
            await AppointmentRows(db, db.Appointments.OrderBy(a => a.StartsAt).Take(100)).ToListAsync(ct))).RequireAuthorization("Registry");
        api.MapPost("/appointments", Book).RequireAuthorization("Registry");
        api.MapPut("/appointments/{id:guid}", ManageAppointment).RequireAuthorization("Registry");
        api.MapGet("/doctors", async (ClinicDb db, CancellationToken ct) => Results.Ok(await db.Users
            .Where(user => user.ClinicId == db.CurrentClinicId && user.ClinicRole == "Doctor")
            .OrderBy(user => user.DisplayName).Select(user => new { user.Id, user.DisplayName }).ToListAsync(ct)))
            .RequireAuthorization("Registry");

        api.MapDirectories();
        api.MapDentalCharts();
        api.MapDentalTreatment();
        api.MapCommonCare();
        api.MapClinicExtensions();
        var clinical = api.MapGroup("/pregnancies").RequireAuthorization("Clinical")
            .AddEndpointFilter(new EnabledModuleFilter("pregnancy"));
        clinical.MapGet("/patient/{patientId:guid}", PregnancyProfile);
        clinical.MapPost("/", RegisterPregnancy);
        clinical.MapPut("/{pregnancyId:guid}/anc", SaveAnc);

        api.MapPost("/users", CreateUser).RequireAuthorization("Admin");
        api.MapPut("/settings/modules", UpdateModules).RequireAuthorization("Admin");
    }

    private static IQueryable<AppointmentRow> AppointmentRows(ClinicDb db, IQueryable<Appointment> appointments) =>
        from appointment in appointments
        join patient in db.Patients on appointment.PatientId equals patient.Id
        orderby appointment.StartsAt, appointment.Id
        select new AppointmentRow(appointment.Id, appointment.StartsAt, appointment.Type,
            appointment.Specialty, appointment.Status, patient.FirstName + " " + patient.LastName,
            appointment.PatientId, appointment.DoctorId, appointment.Version, db.Users.Where(u => u.ClinicId == appointment.ClinicId && u.Id == appointment.DoctorId).Select(u => u.DisplayName).FirstOrDefault());

    private static async Task<IResult> Dashboard(ClinicDb db, System.Security.Claims.ClaimsPrincipal user, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var offset = TimeSpan.FromMinutes(330);
        var today = DateOnly.FromDateTime(now.ToOffset(offset).Date);
        DateTimeOffset Start(DateOnly date) => new(date.ToDateTime(TimeOnly.MinValue), offset);
        var start = Start(today);
        var end = start.AddDays(1);
        var appointments = await AppointmentRows(db, db.Appointments.Where(a => a.StartsAt >= start && a.StartsAt < end))
            .ToListAsync(ct);
        var dates = await db.Appointments.Where(a => a.StartsAt >= start.AddDays(-13) && a.StartsAt < end
            && a.Status != "Cancelled").Select(a => a.StartsAt).ToListAsync(ct);
        var counts = dates.GroupBy(date => DateOnly.FromDateTime(date.ToOffset(offset).Date))
            .ToDictionary(group => group.Key, group => group.Count());
        var clinician = user.IsInRole("Doctor");
        var visitCounts = clinician ? await db.Consultations
            .Where(visit => visit.Completed && visit.Date >= today.AddDays(-13) && visit.Date <= today)
            .GroupBy(visit => visit.Date).Select(group => new { Date = group.Key, Count = group.Count() })
            .ToDictionaryAsync(group => group.Date, group => group.Count, ct) : new Dictionary<DateOnly, int>();
        var trend = Enumerable.Range(-13, 14).Select(days => today.AddDays(days))
            .Select(date => new { Date = date, Count = counts.GetValueOrDefault(date), Visits = visitCounts.GetValueOrDefault(date) });
        var registered = await db.Patients.CountAsync(p => p.CreatedAt >= start && p.CreatedAt < end, ct);
        var recentPatients = await db.Patients.OrderByDescending(p => p.CreatedAt).ThenBy(p => p.Id).Take(5)
            .Select(p => new { name = p.FirstName + " " + p.LastName, p.Number, p.CreatedAt }).ToListAsync(ct);
        var totalPatients = await db.Patients.CountAsync(ct);
        if (user.IsInRole("Clinic Admin"))
        {
            var collectedToday = await db.Payments.Where(p => p.ReceivedAt >= start && p.ReceivedAt < end).SumAsync(p => p.Amount, ct);
            var firstMonth = new DateOnly(today.Year, today.Month, 1).AddMonths(-5);
            var revenueStart = Start(firstMonth);
            var revenueEnd = Start(new DateOnly(today.Year, today.Month, 1).AddMonths(1));
            var revenue = await db.Payments.Where(payment => payment.ReceivedAt >= revenueStart && payment.ReceivedAt < revenueEnd)
                .GroupBy(payment => new { payment.ReceivedAt.Year, payment.ReceivedAt.Month })
                .Select(group => new { group.Key.Year, group.Key.Month, Amount = group.Sum(payment => payment.Amount) })
                .ToDictionaryAsync(group => group.Year * 100 + group.Month, group => group.Amount, ct);
            var monthly = Enumerable.Range(0, 6).Select(index => firstMonth.AddMonths(index))
                .Select(month => new RevenuePoint(month, revenue.GetValueOrDefault(month.Year * 100 + month.Month))).ToList();
            var pending = await db.Bills.Where(b => !b.Cancelled).SumAsync(bill => bill.Total - bill.Paid, ct);
            return Results.Ok(new { today, appointments, trend, registered, recentPatients, totalPatients, collectedToday, monthly, pending });
        }
        var clinic = await db.Clinics.SingleAsync(c => c.Id == db.CurrentClinicId, ct);
        var visitsToday = visitCounts.GetValueOrDefault(today);
        var dentalEnabled = clinician && ClinicModules.Enabled(clinic.ModuleCodes).Any(m => m.Code == "dental-chart");
        var dental = dentalEnabled ? new {
            patients = await db.DentalPlans.Select(p => p.PatientId).Union(db.DentalSnapshots.Select(s => s.PatientId)).CountAsync(ct),
            planned = await db.DentalPlans.CountAsync(ct),
            active = await db.DentalSessions.Where(s => s.Status == "Scheduled").Select(s => s.DentalPlanId).Distinct().CountAsync(ct),
            completedSessions = await db.DentalSessions.CountAsync(s => s.Status == "Completed", ct),
            recent = await (from session in db.DentalSessions
                join plan in db.DentalPlans on session.DentalPlanId equals plan.Id
                join patient in db.Patients on plan.PatientId equals patient.Id
                where session.StartsAt <= now
                orderby session.StartsAt descending
                select new { patient = patient.FirstName + " " + patient.LastName, session.StartsAt, session.Status }).Take(5).ToListAsync(ct),
            distribution = await db.DentalPlans.SelectMany(p => p.Items).GroupBy(i => i.Procedure)
                .Select(g => new { label = g.Key, count = g.Count() }).OrderByDescending(g => g.count).Take(5).ToListAsync(ct)
        } : null;
        int? pendingFollowUps = clinician ? await db.Consultations.CountAsync(v => v.Completed && v.FollowUp >= today, ct) : null;
        if (clinician && ClinicModules.Enabled(clinic.ModuleCodes).Any(m => m.Code == "pregnancy"))
            pendingFollowUps += await db.AncVisits.CountAsync(v => v.Completed && v.NextVisit >= today && db.Pregnancies.Any(p => p.Id == v.PregnancyId && p.IsActive), ct);
        var followUps = clinician ? (await UpcomingFollowUps(db, today, ct)).Take(5).ToArray() : null;
        if (!clinician || !ClinicModules.Enabled(clinic.ModuleCodes).Any(m => m.Code == "pregnancy"))
            return Results.Ok(new { today, appointments, trend, registered, recentPatients, totalPatients, pendingFollowUps, dental, followUps, visitsToday = clinician ? (int?)visitsToday : null });
        var datesOfPregnancy = await db.Pregnancies.Where(p => p.IsActive).Select(p => p.Lmp).ToListAsync(ct);
        var trimesters = new int[3];
        foreach (var lmp in datesOfPregnancy)
        {
            var days = today.DayNumber - lmp.DayNumber;
            trimesters[days < 98 ? 0 : days < 196 ? 1 : 2]++;
        }
        var expectedDeliveries = await db.Pregnancies.Where(p => p.IsActive && p.ExpectedDelivery >= today)
            .Join(db.Patients, p => p.PatientId, p => p.Id, (p, patient) => new { date = p.ExpectedDelivery, patient = patient.FirstName + " " + patient.LastName })
            .OrderBy(x => x.date).Take(5).ToListAsync(ct);
        var ancTrend = await db.AncVisits.Where(v => v.Completed && v.Date >= today.AddDays(-13) && v.Date <= today)
            .GroupBy(v => v.Date).Select(g => new { date = g.Key, count = g.Count() }).ToListAsync(ct);
        var ancToday = await db.AncVisits.CountAsync(visit => visit.Date == today && visit.Completed, ct);
        return Results.Ok(new { today, appointments, trend, registered, recentPatients, totalPatients, pendingFollowUps, dental, visitsToday, followUps, activePregnancies = datesOfPregnancy.Count, ancToday, ancTrend, expectedDeliveries, trimesters });
    }

    private static async Task<FollowUpRow[]> UpcomingFollowUps(ClinicDb db, DateOnly today, CancellationToken ct)
    {
        var general = await (
            from visit in db.Consultations
            join patient in db.Patients on visit.PatientId equals patient.Id
            where visit.Completed && visit.FollowUp >= today
            orderby visit.FollowUp, visit.Id
            select new FollowUpRow(visit.Id, visit.FollowUp!.Value, "Consultation", patient.FirstName + " " + patient.LastName))
            .Take(100).ToListAsync(ct);
        var moduleCodes = await db.Clinics.Where(clinic => clinic.Id == db.CurrentClinicId)
            .Select(clinic => clinic.ModuleCodes).SingleAsync(ct);
        if (ClinicModules.Enabled(moduleCodes).Any(module => module.Code == "pregnancy"))
        {
            general.AddRange(await (
                from visit in db.AncVisits
                join pregnancy in db.Pregnancies on visit.PregnancyId equals pregnancy.Id
                join patient in db.Patients on pregnancy.PatientId equals patient.Id
                where pregnancy.IsActive && visit.Completed && visit.NextVisit >= today
                orderby visit.NextVisit, visit.Id
                select new FollowUpRow(visit.Id, visit.NextVisit!.Value, "ANC Checkup", patient.FirstName + " " + patient.LastName))
                .Take(100).ToListAsync(ct));
        }
        return general.OrderBy(item => item.DueOn).ThenBy(item => item.Id).Take(100).ToArray();
    }

    private static async Task<IResult> Patients(string? search, int? page, string? sort, int? size, ClinicDb db, CancellationToken ct)
    {
        int pageSize = size is 10 or 20 or 25 or 50 ? size.Value : 20;
        var query = db.Patients.AsNoTracking().Where(p => !p.Archived);
        if (search?.Trim() is { Length: > 0 } term)
        {
            if (term.Length > 100) return Results.BadRequest();
            query = query.Where(p => (p.FirstName + " " + p.LastName).Contains(term)
                || p.Number.Contains(term) || p.Mobile.Contains(term));
        }
        var count = await query.CountAsync(ct);
        int index = Math.Clamp(page.GetValueOrDefault(1), 1, Math.Max(1, (int)Math.Ceiling((double)count / pageSize)));
        var ordered = sort switch {
            "name-desc" => query.OrderByDescending(p => p.LastName).ThenByDescending(p => p.FirstName),
            "recent" => query.OrderByDescending(p => p.CreatedAt),
            _ => query.OrderBy(p => p.LastName).ThenBy(p => p.FirstName)
        };
        var patients = await ordered.ThenBy(p => p.Id)
            .Skip((index - 1) * pageSize).Take(pageSize).Select(PatientSummary.Projection).ToListAsync(ct);
        return Results.Ok(new { patients, count, page = index });
    }

    private static async Task<IResult> RegisterPatient(PatientInput input, ClinicDb db, CancellationToken ct)
    {
        if (InvalidPatient(input)) return Bad("Enter a valid name, date of birth, gender and mobile number.");

        var mobile = input.Mobile.Trim();
        var firstName = input.FirstName.Trim();
        var lastName = input.LastName.Trim();
        if (await db.Patients.AnyAsync(p => p.Mobile == mobile && p.FirstName == firstName &&
            p.LastName == lastName && p.DateOfBirth == input.DateOfBirth, ct))
            return Results.Conflict(new { error = "A matching patient already exists." });
        var patient = new Patient
        {
            ClinicId = db.CurrentClinicId!.Value,
            Number = "PAT-" + Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(8)),
            FirstName = firstName, LastName = lastName, Gender = input.Gender.Trim(), Mobile = mobile,
            DateOfBirth = input.DateOfBirth, Address = input.Address, Email = input.Email, BloodGroup = input.BloodGroup
        };
        db.Patients.Add(patient);
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/patients/{patient.Id}", new { patient.Id, patient.Number });
    }

    private static async Task<IResult> Book(AppointmentInput input, ClinicDb db, CancellationToken ct)
    {
        var clinic = await db.Clinics.SingleAsync(x => x.Id == db.CurrentClinicId, ct);
        if (!Text(input.Type, 80) || !clinic.SpecialtyCodes.Split(',').Contains(input.Specialty)
            || input.StartsAt < DateTimeOffset.UtcNow || input.StartsAt > DateTimeOffset.UtcNow.AddYears(1))
            return Bad("Select a future appointment time and a configured specialization.");
        if (!await db.Patients.AnyAsync(x => x.Id == input.PatientId && !x.Archived, ct)) return Results.NotFound();
        if (!await db.Users.AnyAsync(user => user.Id == input.DoctorId && user.ClinicId == clinic.Id
            && user.ClinicRole == "Doctor", ct)) return Bad("Select a doctor from your clinic.");
        var appointment = new Appointment
        {
            ClinicId = clinic.Id, PatientId = input.PatientId, StartsAt = input.StartsAt,
            Type = input.Type.Trim(), Specialty = input.Specialty, DoctorId = input.DoctorId
        };
        db.Appointments.Add(appointment);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException exception) when (IsUniqueConflict(exception))
        { return Results.Conflict(new { error = "The doctor already has an appointment at this time." }); }
        return Results.Created($"/api/appointments", new { appointment.Id });
    }

    private static async Task<IResult> ManageAppointment(Guid id, AppointmentChange input, ClinicDb db, CancellationToken ct)
    {
        if (input.Version is not { Length: 8 } ||
            input.Status is not ("Scheduled" or "Confirmed" or "Waiting" or "In Progress" or "Completed" or "Cancelled" or "No Show") ||
            (input.StartsAt is { } proposed && (proposed < DateTimeOffset.UtcNow || proposed > DateTimeOffset.UtcNow.AddYears(1))))
            return Bad("Select a valid status and future time for rescheduling.");
        var appointment = await db.Appointments.SingleOrDefaultAsync(record => record.Id == id, ct);
        if (appointment is null) return Results.NotFound();
        if (appointment.Status is "Completed" or "Cancelled" or "No Show" || !appointment.Version.SequenceEqual(input.Version))
            return Results.Conflict(new { error = "This appointment is closed or has changed." });
        if (input.DoctorId!=null) {
            if (!await db.Users.AnyAsync(u=>u.Id==input.DoctorId && u.ClinicId==db.CurrentClinicId && u.ClinicRole=="Doctor",ct))return Bad("Select a clinic doctor.");
            appointment.DoctorId=input.DoctorId;
        }
        if(input.Type!=null){if(!Text(input.Type,80))return Bad("Enter a visit type.");appointment.Type=input.Type.Trim();}
        if(input.Specialty!=null){var clinic=await db.Clinics.SingleAsync(c=>c.Id==db.CurrentClinicId,ct);if(!clinic.SpecialtyCodes.Split(',').Contains(input.Specialty))return Bad("Select a configured specialization.");appointment.Specialty=input.Specialty;}
        if (input.StartsAt is { } startsAt) appointment.StartsAt = startsAt;
        appointment.Status = input.Status;
        appointment.SlotReleased = input.Status is "Cancelled" or "No Show";
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException)
        { return Results.Conflict(new { error = "The appointment changed. Reload before saving." }); }
        catch (DbUpdateException exception) when (IsUniqueConflict(exception))
        { return Results.Conflict(new { error = "The doctor already has an appointment at this time." }); }
        return Results.NoContent();
    }

    private static async Task<IResult> PregnancyProfile(Guid patientId, ClinicDb db, CancellationToken ct)
    {
        var patient = await db.Patients.Where(x => x.Id == patientId)
            .Select(PatientSummary.Projection).SingleOrDefaultAsync(ct);
        if (patient is null) return Results.NotFound();
        var pregnancies = await db.Pregnancies.Where(x => x.PatientId == patientId)
            .OrderByDescending(x => x.IsActive).ThenByDescending(x => x.RegisteredOn)
            .Select(x => new PregnancySummary(x.Id, x.RegisteredOn, x.Lmp, x.ExpectedDelivery, x.Risk, x.IsActive))
            .ToListAsync(ct);
        var current = pregnancies.FirstOrDefault();
        var visits = current is null ? [] : await db.AncVisits.Where(x => x.PregnancyId == current.Id)
            .OrderByDescending(x => x.Date).Select(x => new AncSummary(x.Id, x.Version, x.Date, x.Type,
                x.Complaints, x.Weight, x.BloodPressure, x.Pulse, x.Temperature, x.Hemoglobin,
                x.UrineProtein, x.UrineSugar, x.FetalAssessment, x.Examination, x.Diagnosis, x.Advice,
                x.NextVisit, x.HighRiskReview, x.Completed)).ToListAsync(ct);
        return Results.Ok(new { patient, pregnancies, visits });
    }

    private static async Task<IResult> RegisterPregnancy(PregnancyInput input, ClinicDb db, CancellationToken ct)
    {
        if (!Text(input.Risk, 80) || input.Lmp.Year < 1900 || input.Lmp > input.RegisteredOn
            || input.ExpectedDelivery <= input.Lmp)
            return Bad("Enter valid dates and a clinician-recorded risk classification.");
        if (!await db.Patients.AnyAsync(x => x.Id == input.PatientId, ct)) return Results.NotFound();
        if (await db.Pregnancies.AnyAsync(x => x.PatientId == input.PatientId && x.IsActive, ct))
            return Results.Conflict(new { error = "This patient already has an active pregnancy." });
        var pregnancy = new Pregnancy
        {
            ClinicId = db.CurrentClinicId!.Value, PatientId = input.PatientId,
            Lmp = input.Lmp, RegisteredOn = input.RegisteredOn,
            ExpectedDelivery = input.ExpectedDelivery, Risk = input.Risk.Trim()
        };
        db.Pregnancies.Add(pregnancy);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException exception) when (IsUniqueConflict(exception))
        { return Results.Conflict(new { error = "This patient already has an active pregnancy." }); }
        return Results.Created("/api/pregnancies", new { pregnancy.Id });
    }

    private static async Task<IResult> SaveAnc(Guid pregnancyId, AncInput input, ClinicDb db, CancellationToken ct)
    {
        var pregnancy = await db.Pregnancies.SingleOrDefaultAsync(x => x.Id == pregnancyId, ct);
        if (pregnancy is null) return Results.NotFound();
        if (!pregnancy.IsActive) return Results.Conflict(new { error = "This pregnancy is closed." });
        if (input.Date < pregnancy.RegisteredOn || input.NextVisit < input.Date ||
            !Text(input.Type, 50) || input.Weight is <= 0 or > 999 ||
            input.Pulse is <= 0 or > 999 || input.Temperature is <= 0 or > 999 ||
            input.Hemoglobin is <= 0 or > 999 || input.Version is { Length: not 8 } ||
            new[] { input.Complaints, input.BloodPressure, input.UrineProtein, input.UrineSugar,
                input.FetalAssessment, input.Examination, input.Diagnosis, input.Advice }.Any(text => text?.Length > 2000) ||
            (input.Completed && (!Text(input.Complaints, 2000) || input.Weight is null ||
                !Text(input.BloodPressure, 50) || !Text(input.Diagnosis, 2000) || input.NextVisit is null)))
            return Bad("Check the visit dates and required ANC fields.");
        var record = await db.AncVisits.SingleOrDefaultAsync(x => x.PregnancyId == pregnancyId && !x.Completed, ct);
        if ((record is null) != (input.Version is null) ||
            (record is not null && !record.Version.SequenceEqual(input.Version!)))
            return Results.Conflict(new { error = "The draft changed. Reload the pregnancy before saving." });

        if (record is null)
        {
            record = new AncVisit
            {
                ClinicId = pregnancy.ClinicId, PregnancyId = pregnancyId, Type = "", Complaints = "",
                BloodPressure = "", UrineProtein = "", UrineSugar = "", FetalAssessment = "",
                Examination = "", Diagnosis = "", Advice = ""
            };
            db.AncVisits.Add(record);
        }
        record.Date = input.Date;
        record.Type = input.Type.Trim();
        record.Complaints = input.Complaints?.Trim() ?? "";
        record.Weight = input.Weight;
        record.BloodPressure = input.BloodPressure?.Trim() ?? "";
        record.Pulse = input.Pulse;
        record.Temperature = input.Temperature;
        record.Hemoglobin = input.Hemoglobin;
        record.UrineProtein = input.UrineProtein ?? "";
        record.UrineSugar = input.UrineSugar ?? "";
        record.FetalAssessment = input.FetalAssessment ?? "";
        record.Examination = input.Examination ?? "";
        record.Diagnosis = input.Diagnosis ?? "";
        record.Advice = input.Advice ?? "";
        record.NextVisit = input.NextVisit;
        record.HighRiskReview = input.HighRiskReview;
        record.Completed = input.Completed;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException)
        { return Results.Conflict(new { error = "The draft changed. Reload the pregnancy before saving." }); }
        catch (DbUpdateException exception) when (IsUniqueConflict(exception))
        { return Results.Conflict(new { error = "Another draft was created. Reload the pregnancy before saving." }); }
        return Results.Ok(new { record.Id, record.Version, record.Completed });
    }

    private static async Task<IResult> CreateUser(UserInput input, ClinicDb db, UserManager<ClinicUser> users)
    {
        if (!Text(input.DisplayName, 150) || !Text(input.Email, 254) || !Text(input.Password, 128)
            || input.Role is not ("Doctor" or "Receptionist" or "Clinic Admin" or "Pharmacist"))
            return Bad("Enter valid user details and a supported role.");
        var phone = input.PhoneNumber?.Trim();
        if (!string.IsNullOrEmpty(phone) &&
            !System.Text.RegularExpressions.Regex.IsMatch(phone, @"\A(?:[0-9]{10}|\+[1-9][0-9]{9,14})\z"))
            return Bad("Enter a 10-digit mobile number or an international number with country code.");
        var user = new ClinicUser
        {
            ClinicId = db.CurrentClinicId!.Value, DisplayName = input.DisplayName.Trim(),
            UserName = input.Email.Trim(), Email = input.Email.Trim(), ClinicRole = input.Role, LockoutEnabled = true,
            PhoneNumber = string.IsNullOrEmpty(phone) ? null : phone
        };
        var result = await users.CreateAsync(user, input.Password);
        return result.Succeeded ? Results.Created("/api/users", new { user.Id }) :
            Bad(string.Join(" ", result.Errors.Select(e => e.Description)));
    }

    private static async Task<IResult> UpdateModules(ModuleInput input, ClinicDb db, CancellationToken ct)
    {
        var clinic = await db.Clinics.SingleAsync(x => x.Id == db.CurrentClinicId, ct);
        if (input.EnablePregnancy && !clinic.SpecialtyCodes.Split(',').Contains("gynecology"))
            return Bad("Gynecology must be configured to enable pregnancy tracking.");
        var codes = clinic.ModuleCodes.Split(',', StringSplitOptions.RemoveEmptyEntries).ToHashSet();
        if (input.EnablePregnancy) codes.Add("pregnancy"); else codes.Remove("pregnancy");
        if (input.EnableDental is true && !clinic.SpecialtyCodes.Split(',').Contains("dental"))
            return Bad("Dental specialization must be configured to enable the dental chart.");
        if (input.EnableDental is true) codes.Add("dental-chart");
        if (input.EnableDental is false) codes.Remove("dental-chart");
        clinic.ModuleCodes = string.Join(',', codes.Order());
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }

    private static bool Text(string? text, int limit) => !string.IsNullOrWhiteSpace(text) && text.Length <= limit;
    private static IResult Bad(string message) => Results.BadRequest(new { error = message });
    private static bool IsUniqueConflict(DbUpdateException exception) =>
        exception.InnerException is SqlException { Number: 2601 or 2627 };

    private record PatientInput(string FirstName, string LastName, DateOnly DateOfBirth, string Gender,
        string Mobile, string? Email, string? Address, string? BloodGroup);
    private record PatientSummary(Guid Id, string Number, string FirstName, string LastName,
        DateOnly DateOfBirth, string Gender, string Mobile, string? Email, string? Address, string? BloodGroup)
    {
        internal static readonly System.Linq.Expressions.Expression<Func<Patient, PatientSummary>> Projection =
            p => new PatientSummary(p.Id, p.Number, p.FirstName, p.LastName, p.DateOfBirth, p.Gender,
                p.Mobile, p.Email, p.Address, p.BloodGroup);
    }
    private record FollowUpRow(Guid Id, DateOnly DueOn, string Type, string Patient);
    private record RevenuePoint(DateOnly Month, decimal Amount);
    private record AppointmentInput(Guid PatientId, DateTimeOffset StartsAt, string Specialty, string Type, string DoctorId);
    private record AppointmentChange(DateTimeOffset? StartsAt, string Status, byte[] Version, string? DoctorId=null, string? Type=null, string? Specialty=null);
    private record AppointmentRow(Guid Id, DateTimeOffset StartsAt, string Type, string Specialty, string Status,
        string Patient, Guid PatientId, string? DoctorId, byte[] Version, string? DoctorName);
    private record PregnancyInput(Guid PatientId, DateOnly RegisteredOn, DateOnly Lmp, DateOnly ExpectedDelivery, string Risk);
    private record PregnancySummary(Guid Id, DateOnly RegisteredOn, DateOnly Lmp, DateOnly ExpectedDelivery, string Risk, bool IsActive);
    private record AncInput(byte[]? Version, DateOnly Date, string Type, string? Complaints, decimal? Weight,
        string? BloodPressure, int? Pulse, decimal? Temperature, decimal? Hemoglobin, string? UrineProtein,
        string? UrineSugar, string? FetalAssessment, string? Examination, string? Diagnosis, string? Advice,
        DateOnly? NextVisit, bool HighRiskReview, bool Completed);
    private record AncSummary(Guid Id, byte[] Version, DateOnly Date, string Type, string Complaints, decimal? Weight,
        string BloodPressure, int? Pulse, decimal? Temperature, decimal? Hemoglobin, string UrineProtein,
        string UrineSugar, string FetalAssessment, string Examination, string Diagnosis, string Advice,
        DateOnly? NextVisit, bool HighRiskReview, bool Completed);
    private record UserInput(string DisplayName, string Email, string Password, string Role, string? PhoneNumber = null);
    private record ModuleInput(bool EnablePregnancy, bool? EnableDental);
}















