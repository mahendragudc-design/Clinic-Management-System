namespace ClinicManagementSystem.Domain;

public sealed class Consultation : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid PatientId { get; set; }
    public Guid? AppointmentId { get; set; }
    public decimal Fee { get; set; }
    public Guid? BilledInvoiceId { get; set; }
    public required string DoctorId { get; set; }
    public DateOnly Date { get; set; }
    [System.ComponentModel.DataAnnotations.MaxLength(3000)] public string? MedicalHistory { get; set; }
    [System.ComponentModel.DataAnnotations.MaxLength(3000)] public string? DoctorNotes { get; set; }
    [System.ComponentModel.DataAnnotations.MaxLength(20)] public string? BloodPressure { get; set; }
    [System.ComponentModel.DataAnnotations.MaxLength(12)] public string? Temperature { get; set; }
    [System.ComponentModel.DataAnnotations.MaxLength(12)] public string? Weight { get; set; }
    [System.ComponentModel.DataAnnotations.MaxLength(12)] public string? Pulse { get; set; }
    public required string Complaints { get; set; }
    public required string Examination { get; set; }
    public required string Diagnosis { get; set; }
    public required string Plan { get; set; }
    public DateOnly? FollowUp { get; set; }
    public bool Completed { get; set; }
    public byte[] Version { get; set; } = [];
}

public sealed class Prescription : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid PatientId { get; set; }
    public Guid? BilledInvoiceId { get; set; }
    public required string DoctorName { get; set; }
    public DateTimeOffset IssuedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<PrescriptionItem> Items { get; set; } = [];
}

public sealed class PrescriptionItem
{
    public Guid? StockMedicineId { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PrescriptionId { get; set; }
    public int Quantity { get; set; } = 1;
    public decimal UnitPrice { get; set; }
    public decimal Discount { get; set; }
    public bool Supplied { get; set; }
    public required string Medicine { get; set; }
    public required string Strength { get; set; }
    public required string Dosage { get; set; }
    public required string Frequency { get; set; }
    public required string Duration { get; set; }
    public required string Instructions { get; set; }
}

public sealed class Bill : IClinicRecord
{
    public decimal Discount {get;set;}
    public decimal TaxRate {get;set;}
    public decimal TaxAmount {get;set;}
    public bool Integrated {get;set;}
    public bool Cancelled { get; set; }
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid PatientId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public decimal Total { get; set; }
    public decimal Paid { get; set; }
    public byte[] Version { get; set; } = [];
    public List<BillItem> Items { get; set; } = [];
}

public sealed class BillItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BillId { get; set; }
    public required string Description { get; set; }
    public decimal Amount { get; set; }
}

public sealed class Payment : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid BillId { get; set; }
    public Guid? RequestId {get;set;}
    [System.ComponentModel.DataAnnotations.MaxLength(100)] public string? Reference {get;set;}
    public DateTimeOffset ReceivedAt { get; set; } = DateTimeOffset.UtcNow;
    public required string Method { get; set; }
    public decimal Amount { get; set; }
}

public sealed class RegistryAudit : IClinicRecord
{
    public long Id {get;set;}
    public Guid ClinicId {get;set;}
    public Guid RecordId {get;set;}
    public required string Actor {get;set;}
    public string? PreviousRecord {get;set;}
    public required string Action {get;set;}
    public DateTimeOffset At {get;set;} = DateTimeOffset.UtcNow;
}

public sealed class PatientReport : IClinicRecord
{
    public Guid Id {get;set;}=Guid.NewGuid();
    public Guid ClinicId {get;set;}
    public Guid PatientId {get;set;}
    public Guid? ConsultationId {get;set;}
    public required string Name {get;set;}
    public required string TestType {get;set;}
    public required string Findings {get;set;}
    public required string Remarks {get;set;}
    public DateOnly Date {get;set;}
    public decimal Charge {get;set;}
    public Guid? BilledInvoiceId {get;set;}
    public required string MediaType {get;set;}
    public required byte[] Content {get;set;}
}
