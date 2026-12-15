using ClinicManagementSystem.Application;
using ClinicManagementSystem.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace ClinicManagementSystem.Infrastructure;

public sealed class ClinicUser : IdentityUser
{
    public string? RegistrationNumber {get;set;}
    public Guid ClinicId { get; set; }
    public required string DisplayName { get; set; }
    public required string ClinicRole { get; set; }
    public string? RefreshHash { get; set; }
    public DateTimeOffset? RefreshExpiresAt { get; set; }
}

public sealed class ClinicDb(DbContextOptions<ClinicDb> options, ICurrentClinic clinic)
    : IdentityDbContext<ClinicUser>(options)
{
    public Guid? CurrentClinicId => clinic.Id;
    public DbSet<Clinic> Clinics => Set<Clinic>();
    public DbSet<Patient> Patients => Set<Patient>();
    public DbSet<Pregnancy> Pregnancies => Set<Pregnancy>();
    public DbSet<AncVisit> AncVisits => Set<AncVisit>();
    public DbSet<DentalSnapshot> DentalSnapshots => Set<DentalSnapshot>();
    public DbSet<DentalPlan> DentalPlans => Set<DentalPlan>();
    public DbSet<DentalSession> DentalSessions => Set<DentalSession>();
    public DbSet<DentalFinding> DentalFindings => Set<DentalFinding>();
    public DbSet<Consultation> Consultations => Set<Consultation>();
    public DbSet<Prescription> Prescriptions => Set<Prescription>();
    public DbSet<Bill> Bills => Set<Bill>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<Appointment> Appointments => Set<Appointment>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        base.OnModelCreating(model);
        model.Entity<Clinic>().Property(x => x.Name).HasMaxLength(150);
        model.Entity<ClinicUser>().HasOne<Clinic>().WithMany().HasForeignKey(x => x.ClinicId)
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<ClinicUser>().Property(x => x.RefreshHash).HasMaxLength(64);
        model.Entity<ClinicUser>().HasIndex(x => x.RefreshHash).IsUnique();
        ConfigureTenant<RegistryAudit>(model);
        ConfigureTenant<MedicineStock>(model);
        ConfigureTenant<StockReceipt>(model);
        ConfigureTenant<PharmacySupplier>(model);
        model.Entity<PharmacySupplier>().HasIndex(x => new { x.ClinicId, x.Name }).IsUnique();
        model.Entity<PharmacySupplier>().Property(x => x.Version).IsRowVersion();
        model.Entity<StockReceipt>().HasOne<PharmacySupplier>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.SupplierId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        ConfigureTenant<StockDispense>(model);
        model.Entity<StockDispense>().Property(x => x.Amount).HasPrecision(18, 2);
        model.Entity<StockDispense>().HasIndex(x => new { x.ClinicId, x.RequestId });
        model.Entity<StockDispense>().HasIndex(x => new { x.ClinicId, x.PrescriptionItemId });
        model.Entity<StockDispense>().HasOne<StockReceipt>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.StockReceiptId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<StockDispense>().HasOne<PrescriptionItem>().WithMany()
            .HasForeignKey(x => x.PrescriptionItemId).OnDelete(DeleteBehavior.Restrict);
        ConfigureTenant<AppointmentCommunication>(model);
        model.Entity<MedicineStock>().HasIndex(x => new { x.ClinicId, x.Name, x.Strength }).IsUnique();
        model.Entity<StockReceipt>().Property(x => x.UnitCost).HasPrecision(12, 2);
        model.Entity<StockReceipt>().HasOne<MedicineStock>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.MedicineId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<StockReceipt>().HasIndex(x => new { x.ClinicId, x.MedicineId, x.ReceivedAt });
        model.Entity<AppointmentCommunication>().HasOne<Appointment>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.AppointmentId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<AppointmentCommunication>().HasIndex(x => new { x.ClinicId, x.OpenedAt });
        ConfigureTenant<Patient>(model);
        model.Entity<Patient>().HasIndex(x=>new{x.ClinicId,x.CreatedAt}).IncludeProperties(x=>new{x.Number,x.FirstName,x.LastName,x.Mobile});
        ConfigureTenant<Pregnancy>(model);
        ConfigureTenant<AncVisit>(model);
        ConfigureTenant<Appointment>(model);
        model.Entity<Appointment>().HasIndex(x=>new{x.ClinicId,x.StartsAt}).IncludeProperties(x=>new{x.PatientId,x.DoctorId,x.Status,x.Specialty,x.Type});
        model.Entity<Appointment>().Property(x => x.Version).IsRowVersion();
        model.Entity<Appointment>().Property(x => x.DoctorId).HasMaxLength(450);
        model.Entity<ClinicUser>().HasAlternateKey(x => new { x.ClinicId, x.Id });
        model.Entity<Appointment>().HasOne<ClinicUser>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.DoctorId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<Appointment>().HasIndex(x => new { x.ClinicId, x.DoctorId, x.StartsAt }).IsUnique()
            .HasFilter("[DoctorId] IS NOT NULL AND [SlotReleased] = 0");
        ConfigureTenant<PatientReport>(model);
        model.Entity<PatientReport>().HasOne<Patient>().WithMany().HasForeignKey(x=>new{x.ClinicId,x.PatientId}).HasPrincipalKey(p=>new{p.ClinicId,p.Id}).OnDelete(DeleteBehavior.Restrict);
        model.Entity<PatientReport>().Property(x=>x.Charge).HasPrecision(18,2);
        model.Entity<Consultation>().Property(x=>x.Fee).HasPrecision(18,2);
        model.Entity<Bill>().Property(x=>x.Discount).HasPrecision(18,2);
        model.Entity<Bill>().Property(x=>x.TaxRate).HasPrecision(9,4);
        model.Entity<Bill>().Property(x=>x.TaxAmount).HasPrecision(18,2);
        model.Entity<PrescriptionItem>().Property(x=>x.UnitPrice).HasPrecision(18,2);
        model.Entity<PrescriptionItem>().Property(x=>x.Discount).HasPrecision(18,2);
        ConfigureTenant<Consultation>(model);
        ConfigureTenant<Prescription>(model);
        ConfigureTenant<MerchantSettings>(model);
        ConfigureTenant<UpiOrder>(model);
        ConfigureTenant<UpiAudit>(model);
        model.Entity<UpiAudit>().HasIndex(x => x.SettledBankReference).IsUnique();
        var orders = model.Entity<UpiOrder>();
        orders.Property(x => x.Amount).HasPrecision(18, 2);
        orders.HasIndex(x => new { x.ClinicId, x.RequestId }).IsUnique();
        orders.HasIndex(x => x.Utr).IsUnique();
        orders.HasIndex(x => x.RefundUtr).IsUnique();
        orders.HasOne<Bill>().WithMany().HasForeignKey(x => new { x.ClinicId, x.BillId })
            .HasPrincipalKey(x => new { x.ClinicId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        model.Entity<UpiAudit>().HasOne<UpiOrder>().WithMany().HasForeignKey(x => new { x.ClinicId, x.OrderId })
            .HasPrincipalKey(x => new { x.ClinicId, x.Id }).OnDelete(DeleteBehavior.Restrict);
        ConfigureTenant<Bill>(model);
        model.Entity<Bill>().HasIndex(x=>new{x.ClinicId,x.CreatedAt}).IncludeProperties(x=>new{x.PatientId,x.Total,x.Paid,x.Cancelled});
        ConfigureTenant<Payment>(model);
        model.Entity<Payment>().HasIndex(x=>new{x.ClinicId,x.RequestId}).IsUnique().HasFilter("[RequestId] IS NOT NULL");
        model.Entity<Payment>().HasIndex(x=>new{x.ClinicId,x.Method,x.Reference}).IsUnique().HasFilter("[Reference] IS NOT NULL");
        model.Entity<Consultation>().Property(x => x.Version).IsRowVersion();
        model.Entity<Consultation>().HasOne<Patient>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.PatientId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<Prescription>().HasOne<Patient>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.PatientId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<Bill>().HasOne<Patient>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.PatientId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<Payment>().HasOne<Bill>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.BillId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<Bill>().Property(x => x.Version).IsRowVersion();
        model.Entity<Bill>().Property(x => x.Total).HasPrecision(18, 2);
        model.Entity<Bill>().Property(x => x.Paid).HasPrecision(18, 2);
        model.Entity<BillItem>().Property(x => x.Amount).HasPrecision(18, 2);
        model.Entity<Payment>().Property(x => x.Amount).HasPrecision(18, 2);
        model.Entity<Payment>().HasIndex(x => new { x.ClinicId, x.ReceivedAt });
        ConfigureTenant<DentalPlan>(model);
        ConfigureTenant<DentalSession>(model);
        model.Entity<DentalPlan>().HasOne<Patient>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.PatientId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<DentalPlanItem>().Property(x => x.Estimate).HasPrecision(18, 2);
        model.Entity<DentalSession>().HasOne<DentalPlan>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.DentalPlanId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<DentalSession>().HasIndex(x => new { x.ClinicId, x.DentalPlanId, x.StartsAt }).IsUnique();
        ConfigureTenant<DentalSnapshot>(model);
        ConfigureTenant<DentalFinding>(model);
        model.Entity<DentalSnapshot>().Property(x => x.Dentition).HasMaxLength(16);
        model.Entity<DentalSnapshot>().Property(x => x.RecordedBy).HasMaxLength(450);
        model.Entity<DentalSnapshot>().HasIndex(x => new { x.ClinicId, x.PatientId, x.RecordedAt });
        model.Entity<DentalSnapshot>().HasOne<Patient>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.PatientId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<DentalFinding>().Property(x => x.Surface).HasMaxLength(32);
        model.Entity<DentalFinding>().Property(x => x.Condition).HasMaxLength(32);
        model.Entity<DentalFinding>().Property(x => x.Notes).HasMaxLength(2000);
        model.Entity<DentalFinding>().HasIndex(x => new { x.ClinicId, x.SnapshotId, x.Tooth, x.Surface }).IsUnique();
        model.Entity<DentalSnapshot>().HasMany(x => x.Findings).WithOne()
            .HasForeignKey(x => new { x.ClinicId, x.SnapshotId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<Patient>().HasIndex(x => new { x.ClinicId, x.Number }).IsUnique();
        model.Entity<Patient>().HasIndex(x => new { x.ClinicId, x.Mobile });
        model.Entity<Patient>().Property(x => x.Number).HasMaxLength(24);
        model.Entity<Patient>().Property(x => x.Mobile).HasMaxLength(24);
        model.Entity<Pregnancy>().HasIndex(x => new { x.ClinicId, x.PatientId }).IsUnique().HasFilter("[IsActive] = 1");
        model.Entity<Pregnancy>().HasOne<Patient>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.PatientId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<Appointment>().HasOne<Patient>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.PatientId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<AncVisit>().HasOne<Pregnancy>().WithMany()
            .HasForeignKey(x => new { x.ClinicId, x.PregnancyId }).HasPrincipalKey(x => new { x.ClinicId, x.Id })
            .OnDelete(DeleteBehavior.Restrict);
        model.Entity<AncVisit>().HasIndex(x => new { x.ClinicId, x.PregnancyId }).IsUnique().HasFilter("[Completed] = 0");
        model.Entity<AncVisit>().Property(x => x.Version).IsRowVersion();
        model.Entity<AncVisit>().Property(x => x.Weight).HasPrecision(6, 2);
        model.Entity<AncVisit>().Property(x => x.Temperature).HasPrecision(5, 2);
        model.Entity<AncVisit>().Property(x => x.Hemoglobin).HasPrecision(5, 2);
    }

    private void ConfigureTenant<T>(ModelBuilder model) where T : class, IClinicRecord
    {
        model.Entity<T>().HasQueryFilter(record => record.ClinicId == CurrentClinicId);
        model.Entity<T>().HasOne<Clinic>().WithMany().HasForeignKey(record => record.ClinicId)
            .OnDelete(DeleteBehavior.Restrict);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        ValidateTenantChanges();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        ValidateTenantChanges();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    private void ValidateTenantChanges()
    {
        foreach (var entry in ChangeTracker.Entries<IClinicRecord>()
            .Where(entry => entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted))
        {
            if (CurrentClinicId != entry.Entity.ClinicId ||
                (entry.State == EntityState.Modified && entry.Property(x => x.ClinicId).IsModified))
                throw new InvalidOperationException("The record is outside the current clinic.");
        }
    }
}









