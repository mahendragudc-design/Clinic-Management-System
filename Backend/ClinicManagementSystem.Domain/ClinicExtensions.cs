using System.ComponentModel.DataAnnotations;

namespace ClinicManagementSystem.Domain;

public sealed class MedicineStock : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    [MaxLength(140)] public string Name { get; set; } = "";
    [MaxLength(80)] public string Strength { get; set; } = "";
    public int MinimumStock { get; set; }
}

public sealed class StockReceipt : IClinicRecord
{
    public Guid Id { get; set; }
    public Guid ClinicId { get; set; }
    public Guid MedicineId { get; set; }
    public Guid? SupplierId { get; set; }
    [MaxLength(64)] public string Batch { get; set; } = "";
    [MaxLength(140)] public string Supplier { get; set; } = "";
    public DateOnly Expiry { get; set; }
    public int Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public DateTimeOffset ReceivedAt { get; set; }
    [MaxLength(450)] public string Actor { get; set; } = "";
}

public sealed class PharmacySupplier : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    [MaxLength(140)] public string Name { get; set; } = "";
    [MaxLength(140)] public string? Contact { get; set; }
    [MaxLength(32)] public string? Mobile { get; set; }
    [MaxLength(254)] public string? Email { get; set; }
    [MaxLength(500)] public string? Address { get; set; }
    [MaxLength(20)] public string? TaxNumber { get; set; }
    public bool Active { get; set; } = true;
    public byte[] Version { get; set; } = [];
}

public sealed class StockDispense : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid RequestId { get; set; }
    public Guid StockReceiptId { get; set; }
    public Guid PrescriptionItemId { get; set; }
    public Guid? BillId { get; set; }
    public int Quantity { get; set; }
    public decimal Amount { get; set; }
    public DateTimeOffset At { get; set; }
    [MaxLength(450)] public string Actor { get; set; } = "";
}

public sealed class AppointmentCommunication : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid AppointmentId { get; set; }
    [MaxLength(24)] public string Kind { get; set; } = "";
    [MaxLength(450)] public string InitiatedBy { get; set; } = "";
    [MaxLength(450)] public string? ConfirmedBy { get; set; }
    public DateTimeOffset OpenedAt { get; set; }
    public DateTimeOffset? ConfirmedAt { get; set; }
}
