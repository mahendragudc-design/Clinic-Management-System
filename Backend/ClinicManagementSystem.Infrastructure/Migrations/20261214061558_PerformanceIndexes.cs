using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ClinicManagementSystem.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Patients_ClinicId_CreatedAt' AND object_id = OBJECT_ID(N'dbo.Patients')) CREATE INDEX [IX_Patients_ClinicId_CreatedAt] ON [dbo].[Patients] ([ClinicId], [CreatedAt]) INCLUDE ([Number], [FirstName], [LastName], [Mobile]) WITH (MAXDOP = 1, SORT_IN_TEMPDB = ON);");
            migrationBuilder.Sql("IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Bills_ClinicId_CreatedAt' AND object_id = OBJECT_ID(N'dbo.Bills')) CREATE INDEX [IX_Bills_ClinicId_CreatedAt] ON [dbo].[Bills] ([ClinicId], [CreatedAt]) INCLUDE ([PatientId], [Total], [Paid], [Cancelled]) WITH (MAXDOP = 1, SORT_IN_TEMPDB = ON);");
            migrationBuilder.Sql("IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Appointments_ClinicId_StartsAt' AND object_id = OBJECT_ID(N'dbo.Appointments')) CREATE INDEX [IX_Appointments_ClinicId_StartsAt] ON [dbo].[Appointments] ([ClinicId], [StartsAt]) INCLUDE ([PatientId], [DoctorId], [Status], [Specialty], [Type]) WITH (MAXDOP = 1, SORT_IN_TEMPDB = ON);");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP INDEX IF EXISTS [IX_Appointments_ClinicId_StartsAt] ON [dbo].[Appointments];");
            migrationBuilder.Sql("DROP INDEX IF EXISTS [IX_Bills_ClinicId_CreatedAt] ON [dbo].[Bills];");
            migrationBuilder.Sql("DROP INDEX IF EXISTS [IX_Patients_ClinicId_CreatedAt] ON [dbo].[Patients];");
        }
    }
}
