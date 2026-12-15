using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ClinicManagementSystem.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class PharmacySupplierDirectory : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "SupplierId",
                table: "StockReceipt",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "PharmacySupplier",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ClinicId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(140)", maxLength: 140, nullable: false),
                    Contact = table.Column<string>(type: "nvarchar(140)", maxLength: 140, nullable: true),
                    Mobile = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: true),
                    Email = table.Column<string>(type: "nvarchar(254)", maxLength: 254, nullable: true),
                    Address = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    TaxNumber = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    Active = table.Column<bool>(type: "bit", nullable: false),
                    Version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PharmacySupplier", x => x.Id);
                    table.UniqueConstraint("AK_PharmacySupplier_ClinicId_Id", x => new { x.ClinicId, x.Id });
                    table.ForeignKey(
                        name: "FK_PharmacySupplier_Clinics_ClinicId",
                        column: x => x.ClinicId,
                        principalTable: "Clinics",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_StockReceipt_ClinicId_SupplierId",
                table: "StockReceipt",
                columns: new[] { "ClinicId", "SupplierId" });

            migrationBuilder.CreateIndex(
                name: "IX_PharmacySupplier_ClinicId_Name",
                table: "PharmacySupplier",
                columns: new[] { "ClinicId", "Name" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_StockReceipt_PharmacySupplier_ClinicId_SupplierId",
                table: "StockReceipt",
                columns: new[] { "ClinicId", "SupplierId" },
                principalTable: "PharmacySupplier",
                principalColumns: new[] { "ClinicId", "Id" },
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_StockReceipt_PharmacySupplier_ClinicId_SupplierId",
                table: "StockReceipt");

            migrationBuilder.DropTable(
                name: "PharmacySupplier");

            migrationBuilder.DropIndex(
                name: "IX_StockReceipt_ClinicId_SupplierId",
                table: "StockReceipt");

            migrationBuilder.DropColumn(
                name: "SupplierId",
                table: "StockReceipt");
        }
    }
}
