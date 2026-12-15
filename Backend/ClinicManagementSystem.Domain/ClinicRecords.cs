namespace ClinicManagementSystem.Domain;

public interface IClinicRecord
{
    Guid ClinicId { get; set; }
}

public sealed class Clinic
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Name { get; set; }
    public string? Address {get;set;}
    public string? ContactMobile {get;set;}
    public string? ContactEmail {get;set;}
    public string? Logo {get;set;}
    public required string SpecialtyCodes { get; set; }
    public required string ModuleCodes { get; set; }
}

public sealed class Patient : IClinicRecord
{
    public bool Archived { get; set; }
    [System.ComponentModel.DataAnnotations.Timestamp] public byte[] Version { get; set; } = [];
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public required string Number { get; set; }
    public required string FirstName { get; set; }
    public required string LastName { get; set; }
    public DateOnly DateOfBirth { get; set; }
    public required string Gender { get; set; }
    public required string Mobile { get; set; }
    public string? Email { get; set; }
    public string? Address { get; set; }
    public string? BloodGroup { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class Pregnancy : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid PatientId { get; set; }
    public DateOnly RegisteredOn { get; set; }
    public DateOnly Lmp { get; set; }
    public DateOnly ExpectedDelivery { get; set; }
    public required string Risk { get; set; }
    public bool IsActive { get; set; } = true;
}

public sealed class AncVisit : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid PregnancyId { get; set; }
    public DateOnly Date { get; set; }
    public required string Type { get; set; }
    public required string Complaints { get; set; }
    public decimal? Weight { get; set; }
    public required string BloodPressure { get; set; }
    public int? Pulse { get; set; }
    public decimal? Temperature { get; set; }
    public decimal? Hemoglobin { get; set; }
    public required string UrineProtein { get; set; }
    public required string UrineSugar { get; set; }
    public required string FetalAssessment { get; set; }
    public required string Examination { get; set; }
    public required string Diagnosis { get; set; }
    public required string Advice { get; set; }
    public DateOnly? NextVisit { get; set; }
    public bool HighRiskReview { get; set; }
    public bool Completed { get; set; }
    public byte[] Version { get; set; } = [];
}

public sealed class Appointment : IClinicRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ClinicId { get; set; }
    public Guid PatientId { get; set; }
    public DateTimeOffset StartsAt { get; set; }
    public required string Type { get; set; }
    public required string Specialty { get; set; }
    public string Status { get; set; } = "Scheduled";
    public string? DoctorId { get; set; }
    public bool SlotReleased { get; set; }
    public byte[] Version { get; set; } = [];
}


