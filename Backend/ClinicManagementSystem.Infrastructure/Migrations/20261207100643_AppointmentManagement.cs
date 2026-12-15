using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ClinicManagementSystem.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AppointmentManagement : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_AspNetUsers_ClinicId",
                table: "AspNetUsers");

            migrationBuilder.AddColumn<string>(
                name: "DoctorId",
                table: "Appointments",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "SlotReleased",
                table: "Appointments",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<byte[]>(
                name: "Version",
                table: "Appointments",
                type: "rowversion",
                rowVersion: true,
                nullable: false,
                defaultValue: new byte[0]);

            migrationBuilder.AddUniqueConstraint(
                name: "AK_AspNetUsers_ClinicId_Id",
                table: "AspNetUsers",
                columns: new[] { "ClinicId", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_Appointments_ClinicId_DoctorId_StartsAt",
                table: "Appointments",
                columns: new[] { "ClinicId", "DoctorId", "StartsAt" },
                unique: true,
                filter: "[DoctorId] IS NOT NULL AND [SlotReleased] = 0");

            migrationBuilder.AddForeignKey(
                name: "FK_Appointments_AspNetUsers_ClinicId_DoctorId",
                table: "Appointments",
                columns: new[] { "ClinicId", "DoctorId" },
                principalTable: "AspNetUsers",
                principalColumns: new[] { "ClinicId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Appointments_AspNetUsers_ClinicId_DoctorId",
                table: "Appointments");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_AspNetUsers_ClinicId_Id",
                table: "AspNetUsers");

            migrationBuilder.DropIndex(
                name: "IX_Appointments_ClinicId_DoctorId_StartsAt",
                table: "Appointments");

            migrationBuilder.DropColumn(
                name: "DoctorId",
                table: "Appointments");

            migrationBuilder.DropColumn(
                name: "SlotReleased",
                table: "Appointments");

            migrationBuilder.DropColumn(
                name: "Version",
                table: "Appointments");

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUsers_ClinicId",
                table: "AspNetUsers",
                column: "ClinicId");
        }
    }
}
