namespace ClinicManagementSystem.Domain;

public sealed class DentalSnapshot : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid PatientId { get; set; }
    public required string RecordedBy { get; set; }
    public required string Dentition { get; set; }
    public DateTimeOffset RecordedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<DentalFinding> Findings { get; set; } = [];
}

public sealed class DentalFinding : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid SnapshotId { get; set; }
    public int Tooth { get; set; }
    public required string Surface { get; set; }
    public required string Condition { get; set; }
    public string Notes { get; set; } = "";
}
