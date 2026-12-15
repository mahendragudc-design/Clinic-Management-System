using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ClinicManagementSystem.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class ConfirmedPharmacyDispensing : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "StockMedicineId",
                table: "PrescriptionItem",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddUniqueConstraint(
                name: "AK_StockReceipt_ClinicId_Id",
                table: "StockReceipt",
                columns: new[] { "ClinicId", "Id" });

            migrationBuilder.CreateTable(
                name: "StockDispense",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ClinicId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StockReceiptId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PrescriptionItemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BillId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Quantity = table.Column<int>(type: "int", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    At = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Actor = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_StockDispense", x => x.Id);
                    table.ForeignKey(
                        name: "FK_StockDispense_Clinics_ClinicId",
                        column: x => x.ClinicId,
                        principalTable: "Clinics",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_StockDispense_PrescriptionItem_PrescriptionItemId",
                        column: x => x.PrescriptionItemId,
                        principalTable: "PrescriptionItem",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_StockDispense_StockReceipt_ClinicId_StockReceiptId",
                        columns: x => new { x.ClinicId, x.StockReceiptId },
                        principalTable: "StockReceipt",
                        principalColumns: new[] { "ClinicId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_StockDispense_ClinicId_PrescriptionItemId",
                table: "StockDispense",
                columns: new[] { "ClinicId", "PrescriptionItemId" });

            migrationBuilder.CreateIndex(
                name: "IX_StockDispense_ClinicId_RequestId",
                table: "StockDispense",
                columns: new[] { "ClinicId", "RequestId" });

            migrationBuilder.CreateIndex(
                name: "IX_StockDispense_ClinicId_StockReceiptId",
                table: "StockDispense",
                columns: new[] { "ClinicId", "StockReceiptId" });

            migrationBuilder.CreateIndex(
                name: "IX_StockDispense_PrescriptionItemId",
                table: "StockDispense",
                column: "PrescriptionItemId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "StockDispense");

            migrationBuilder.DropUniqueConstraint(
                name: "AK_StockReceipt_ClinicId_Id",
                table: "StockReceipt");

            migrationBuilder.DropColumn(
                name: "StockMedicineId",
                table: "PrescriptionItem");
        }
    }
}
