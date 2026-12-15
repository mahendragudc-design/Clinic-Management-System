using System.Security.Claims;
using ClinicManagementSystem.Application;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.EntityFrameworkCore;

static class DentalTreatment
{
    internal static void MapDentalTreatment(this RouteGroupBuilder api)
    {
        var plans = api.MapGroup("/dental/treatment-plans").RequireAuthorization("Clinical")
            .AddEndpointFilter(new EnabledModuleFilter("dental-chart"));
        plans.MapGet("/{patientId:guid}", GetPlans);
        plans.MapPost("/{patientId:guid}", AddPlan);
        plans.MapPost("/{planId:guid}/sessions", AddSession);
    }

    private static async Task<IResult> GetPlans(Guid patientId, ClinicDb db, CancellationToken ct)
    {
        if (!await db.Patients.AnyAsync(x => x.Id == patientId, ct)) return Results.NotFound();
        var plans = await db.DentalPlans.Where(x => x.PatientId == patientId)
            .OrderByDescending(x => x.StartsOn).ThenBy(x => x.Id).Take(50)
            .Select(plan => new PlanDto(plan.Id, plan.StartsOn, plan.ExpectedCompletion, plan.Notes,
                plan.Items.Select(item => new Line(item.Tooth, item.Procedure, item.PlannedSessions, item.Estimate)).ToArray()))
            .ToListAsync(ct);
        var ids = plans.Select(plan => plan.Id).ToArray();
        var sessions = await db.DentalSessions.Where(x => ids.Contains(x.DentalPlanId)).OrderBy(x => x.StartsAt)
            .Select(x => new SessionDto(x.Id, x.DentalPlanId, x.StartsAt, x.Status, x.Notes)).ToListAsync(ct);
        var lookup = sessions.ToLookup(session => session.PlanId);
        return Results.Ok(plans.Select(plan => new { plan, sessions = lookup[plan.Id] }));
    }

    private static async Task<IResult> AddPlan(Guid patientId, PlanInput input, ClaimsPrincipal user,
        ClinicDb db, CancellationToken ct)
    {
        if (input.StartsOn.Year < 1900 || input.ExpectedCompletion < input.StartsOn || input.Notes?.Length > 2000 ||
            input.Items is not { Length: > 0 and <= 20 } || input.Items.Any(item => item is null ||
                !DentalCatalog.ContainsTooth("Mixed", item.Tooth) || string.IsNullOrWhiteSpace(item.Procedure) ||
                item.Procedure.Length > 150 || item.PlannedSessions is < 1 or > 50 ||
                item.Estimate is < 0 or > 10_000_000 || decimal.Round(item.Estimate, 2) != item.Estimate))
            return Results.BadRequest(new { error = "Check treatment dates, teeth, procedures and planned sessions." });
        if (!await db.Patients.AnyAsync(x => x.Id == patientId, ct)) return Results.NotFound();
        var plan = new DentalPlan
        {
            ClinicId = db.CurrentClinicId!.Value, PatientId = patientId, DentistId = user.FindFirstValue("sub")!,
            StartsOn = input.StartsOn, ExpectedCompletion = input.ExpectedCompletion, Notes = input.Notes?.Trim() ?? "",
            Items = input.Items.Select(item => new DentalPlanItem
            {
                Tooth = item.Tooth, Procedure = item.Procedure.Trim(), PlannedSessions = item.PlannedSessions,
                Estimate = item.Estimate
            }).ToList()
        };
        db.DentalPlans.Add(plan);
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/dental/treatment-plans/{patientId}", new { plan.Id });
    }

    private static async Task<IResult> AddSession(Guid planId, SessionInput input, ClaimsPrincipal user,
        ClinicDb db, CancellationToken ct)
    {
        if (input.StartsAt.Year < 1900 || input.Notes?.Length > 2000 ||
            input.Status is not ("Scheduled" or "Completed" or "Cancelled"))
            return Results.BadRequest(new { error = "Enter a valid session date and status." });
        var plan = await db.DentalPlans.SingleOrDefaultAsync(x => x.Id == planId, ct);
        if (plan is null) return Results.NotFound();
        if (plan.DentistId != user.FindFirstValue("sub")) return Results.Forbid();
        if (DateOnly.FromDateTime(input.StartsAt.ToOffset(TimeSpan.FromMinutes(330)).Date) < plan.StartsOn)
            return Results.BadRequest(new { error = "The session must be on or after the treatment start date." });
        var session = new DentalSession
        {
            ClinicId = plan.ClinicId, DentalPlanId = plan.Id, StartsAt = input.StartsAt,
            Status = input.Status, Notes = input.Notes?.Trim() ?? ""
        };
        db.DentalSessions.Add(session);
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException exception) when (exception.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        { return Results.Conflict(new { error = "A session already exists at this time for this plan." }); }
        return Results.Created($"/api/dental/treatment-plans/{plan.PatientId}", new { session.Id });
    }

    private record Line(int Tooth, string Procedure, int PlannedSessions, decimal Estimate);
    private record PlanInput(DateOnly StartsOn, DateOnly? ExpectedCompletion, string? Notes, Line[] Items);
    private record PlanDto(Guid Id, DateOnly StartsOn, DateOnly? ExpectedCompletion, string Notes, Line[] Items);
    private record SessionInput(DateTimeOffset StartsAt, string Status, string? Notes);
    private record SessionDto(Guid Id, Guid PlanId, DateTimeOffset StartsAt, string Status, string Notes);
}
