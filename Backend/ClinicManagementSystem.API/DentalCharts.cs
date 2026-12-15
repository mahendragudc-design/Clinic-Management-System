using System.Security.Claims;
using ClinicManagementSystem.Application;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.EntityFrameworkCore;

static class DentalCharts
{
    internal static void MapDentalCharts(this RouteGroupBuilder api)
    {
        var chart = api.MapGroup("/dental/chart").RequireAuthorization("Clinical")
            .AddEndpointFilter(new EnabledModuleFilter("dental-chart"));
        chart.MapGet("/catalog", () => Results.Ok(new { DentalCatalog.Conditions, DentalCatalog.Surfaces }));
        chart.MapGet("/{patientId:guid}", History);
        chart.MapPost("/{patientId:guid}", Record);
    }

    private static async Task<IResult> History(Guid patientId, int? page, ClinicDb db, CancellationToken ct)
    {
        if (!await db.Patients.AnyAsync(patient => patient.Id == patientId, ct)) return Results.NotFound();
        int index = Math.Clamp(page.GetValueOrDefault(1), 1, 1000);
        var query = db.DentalSnapshots.Where(chart => chart.PatientId == patientId);
        var count = await query.CountAsync(ct);
        var snapshots = await query.OrderByDescending(chart => chart.RecordedAt).ThenBy(chart => chart.Id)
            .Skip((index - 1) * 10).Take(10)
            .Select(chart => new Snapshot(chart.Id, chart.Dentition, chart.RecordedAt,
                chart.Findings.OrderBy(finding => finding.Tooth).ThenBy(finding => finding.Surface)
                    .Select(finding => new Finding(finding.Tooth, finding.Surface, finding.Condition, finding.Notes))
                    .ToArray()))
            .ToListAsync(ct);
        return Results.Ok(new { snapshots, count, page = index });
    }

    private static async Task<IResult> Record(Guid patientId, ChartInput input, ClaimsPrincipal user, ClinicDb db,
        CancellationToken ct)
    {
        if (input.Dentition is not ("Adult" or "Primary" or "Mixed") ||
            input.Findings is not { Length: > 0 and <= 312 } ||
            input.Findings.Any(finding => finding is null ||
                !DentalCatalog.ContainsTooth(input.Dentition, finding.Tooth) ||
                !DentalCatalog.Surfaces.Contains(finding.Surface) ||
                !DentalCatalog.Conditions.Contains(finding.Condition) || finding.Notes?.Length > 2000) ||
            input.Findings.DistinctBy(finding => (finding.Tooth, finding.Surface)).Count() != input.Findings.Length)
            return Results.BadRequest(new { error = "Enter unique tooth and surface findings for the selected dentition." });
        if (!await db.Patients.AnyAsync(patient => patient.Id == patientId, ct)) return Results.NotFound();
        var clinicId = db.CurrentClinicId!.Value;
        var snapshot = new DentalSnapshot
        {
            ClinicId = clinicId, PatientId = patientId, Dentition = input.Dentition,
            RecordedBy = user.FindFirstValue("sub")!,
            Findings = input.Findings.Select(finding => new DentalFinding
            {
                ClinicId = clinicId, Tooth = finding.Tooth, Surface = finding.Surface,
                Condition = finding.Condition, Notes = finding.Notes?.Trim() ?? ""
            }).ToList()
        };
        db.DentalSnapshots.Add(snapshot);
        await db.SaveChangesAsync(ct);
        return Results.Created($"/api/dental/chart/{patientId}", new { snapshot.Id });
    }

    private record Finding(int Tooth, string Surface, string Condition, string? Notes);
    private record ChartInput(string Dentition, Finding[] Findings);
    private record Snapshot(Guid Id, string Dentition, DateTimeOffset RecordedAt, Finding[] Findings);
}

sealed class EnabledModuleFilter(string code) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context,
        EndpointFilterDelegate next)
    {
        var db = context.HttpContext.RequestServices.GetRequiredService<ClinicDb>();
        var codes = await db.Clinics.Where(x => x.Id == db.CurrentClinicId)
            .Select(x => x.ModuleCodes).SingleAsync(context.HttpContext.RequestAborted);
        return ClinicModules.Enabled(codes).Any(module => module.Code == code)
            ? await next(context) : Results.Forbid();
    }
}
