using System.ComponentModel.DataAnnotations;

namespace ClinicManagementSystem.Domain;

public sealed class MerchantSettings : IClinicRecord
{
    [Key] public Guid ClinicId { get; set; }
    [MaxLength(80)] public string Name { get; set; } = "";
    [MaxLength(120)] public string Vpa { get; set; } = "";
    [MaxLength(4)] public string Mcc { get; set; } = "";
    public bool Enabled { get; set; }
}

public sealed class UpiOrder : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid RequestId { get; set; }
    public Guid? BillId { get; set; }
    public int SubscriptionMonths { get; set; }
    public decimal Amount { get; set; }
    [MaxLength(80)] public required string Merchant { get; set; }
    [MaxLength(120)] public required string Vpa { get; set; }
    [MaxLength(4)] public required string Mcc { get; set; }
    [MaxLength(24)] public string Status { get; set; } = "Pending";
    [MaxLength(12)] public string? Utr { get; set; }
    [MaxLength(12)] public string? RefundUtr { get; set; }
    public DateTimeOffset Created { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? VerifiedAt { get; set; }
    [Timestamp] public byte[] Version { get; set; } = [];
}

public sealed class UpiAudit : IClinicRecord
{
    public long Id { get; set; }
    public Guid ClinicId { get; set; }
    public Guid? OrderId { get; set; }
    public DateTimeOffset At { get; set; } = DateTimeOffset.UtcNow;
    public required string Actor { get; set; }
    public required string Action { get; set; }
    [MaxLength(12)] public string? SettledBankReference { get; set; }
    public required string Evidence { get; set; }
}

