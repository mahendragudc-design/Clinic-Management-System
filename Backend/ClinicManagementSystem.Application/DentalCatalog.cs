namespace ClinicManagementSystem.Application;

public static class DentalCatalog
{
    public static readonly string[] Conditions =
    [
        "Healthy", "Caries", "Missing", "Filled", "Fractured", "Impacted", "Root Canal Treated",
        "Crown", "Implant", "Extraction Planned", "Extraction Completed", "Other"
    ];
    public static readonly string[] Surfaces =
    [
        "Whole tooth", "Mesial", "Distal", "Occlusal / Incisal", "Buccal / Facial", "Lingual / Palatal"
    ];

    public static bool ContainsTooth(string dentition, int tooth)
    {
        int quadrant = tooth / 10, position = tooth % 10;
        return (dentition is "Adult" or "Mixed" && quadrant is >= 1 and <= 4 && position is >= 1 and <= 8)
            || (dentition is "Primary" or "Mixed" && quadrant is >= 5 and <= 8 && position is >= 1 and <= 5);
    }
}
