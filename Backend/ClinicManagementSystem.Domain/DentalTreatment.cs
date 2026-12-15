namespace ClinicManagementSystem.Domain;

public sealed class DentalPlan : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid PatientId { get; set; }
    public required string DentistId { get; set; }
    public DateOnly StartsOn { get; set; }
    public DateOnly? ExpectedCompletion { get; set; }
    public string Notes { get; set; } = "";
    public List<DentalPlanItem> Items { get; set; } = [];
}

public sealed class DentalPlanItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DentalPlanId { get; set; }
    public int Tooth { get; set; }
    public required string Procedure { get; set; }
    public int PlannedSessions { get; set; }
    public decimal Estimate { get; set; }
}

public sealed class DentalSession : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid DentalPlanId { get; set; }
    public DateTimeOffset StartsAt { get; set; }
    public required string Status { get; set; }
    public required string Notes { get; set; }
}
