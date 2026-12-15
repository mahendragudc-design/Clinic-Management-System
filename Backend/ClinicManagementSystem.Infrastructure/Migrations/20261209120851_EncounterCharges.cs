using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ClinicManagementSystem.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class EncounterCharges : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "BilledInvoiceId",
                table: "Prescriptions",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Discount",
                table: "PrescriptionItem",
                type: "decimal(18,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<int>(
                name: "Quantity",
                table: "PrescriptionItem",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "Supplied",
                table: "PrescriptionItem",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<decimal>(
                name: "UnitPrice",
                table: "PrescriptionItem",
                type: "decimal(18,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<Guid>(
                name: "AppointmentId",
                table: "Consultations",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "BilledInvoiceId",
                table: "Consultations",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "Fee",
                table: "Consultations",
                type: "decimal(18,2)",
                nullable: false,
                defaultValue: 0m);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BilledInvoiceId",
                table: "Prescriptions");

            migrationBuilder.DropColumn(
                name: "Discount",
                table: "PrescriptionItem");

            migrationBuilder.DropColumn(
                name: "Quantity",
                table: "PrescriptionItem");

            migrationBuilder.DropColumn(
                name: "Supplied",
                table: "PrescriptionItem");

            migrationBuilder.DropColumn(
                name: "UnitPrice",
                table: "PrescriptionItem");

            migrationBuilder.DropColumn(
                name: "AppointmentId",
                table: "Consultations");

            migrationBuilder.DropColumn(
                name: "BilledInvoiceId",
                table: "Consultations");

            migrationBuilder.DropColumn(
                name: "Fee",
                table: "Consultations");
        }
    }
}
