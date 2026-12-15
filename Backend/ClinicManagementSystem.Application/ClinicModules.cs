namespace ClinicManagementSystem.Application;

public interface ICurrentClinic
{
    Guid? Id { get; }
}

public record Module(string Code, string Name, string Icon, bool Core, string[] Specialties);

public static class ClinicModules
{
    public static readonly string[] Specialties =
    [
        "general", "gynecology", "dental", "pediatrics", "orthopedics", "dermatology",
        "ent", "ophthalmology", "physiotherapy", "homeopathy", "ayurveda", "other"
    ];

    public static readonly Module[] Available =
    [
        new("dashboard", "Dashboard", "⌂", true, []),
        new("patients", "Patients", "♙", true, []),
        new("appointments", "Appointments", "▦", true, []),
        new("communications", "Communications", "◉", true, []),
        new("pharmacy", "Pharmacy & Inventory", "℞", true, []),
        new("visits", "Visits", "♧", true, []),
        new("patient-reports","Patient Reports","▤",true,[]),
        new("prescriptions", "Prescriptions", "℞", true, []),
        new("billing", "Billing", "▤", true, []),
        new("follow-ups", "Follow-ups", "♧", true, []),
        new("reports", "Reports", "▥", true, []),
        new("pregnancy", "Pregnancy Tracking", "♙", false, ["gynecology"]),
        new("dental-chart", "Dental Chart", "◇", false, ["dental"]),
        new("settings", "Settings", "⚙", true, [])
    ];

    public static IEnumerable<Module> Enabled(string codes) =>
        Available.Where(module => module.Core || codes.Split(',').Contains(module.Code));
}


