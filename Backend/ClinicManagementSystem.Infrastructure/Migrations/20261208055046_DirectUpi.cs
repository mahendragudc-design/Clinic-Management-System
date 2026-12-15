using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ClinicManagementSystem.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class DirectUpi : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MerchantSettings",
                columns: table => new
                {
                    ClinicId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Vpa = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Mcc = table.Column<string>(type: "nvarchar(4)", maxLength: 4, nullable: false),
                    Enabled = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MerchantSettings", x => x.ClinicId);
                    table.ForeignKey(
                        name: "FK_MerchantSettings_Clinics_ClinicId",
                        column: x => x.ClinicId,
                        principalTable: "Clinics",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "UpiOrder",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ClinicId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BillId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    SubscriptionMonths = table.Column<int>(type: "int", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    Merchant = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Vpa = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Mcc = table.Column<string>(type: "nvarchar(4)", maxLength: 4, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(24)", maxLength: 24, nullable: false),
                    Utr = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: true),
                    RefundUtr = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: true),
                    Created = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    VerifiedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    Version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UpiOrder", x => x.Id);
                    table.UniqueConstraint("AK_UpiOrder_ClinicId_Id", x => new { x.ClinicId, x.Id });
                    table.ForeignKey(
                        name: "FK_UpiOrder_Bills_ClinicId_BillId",
                        columns: x => new { x.ClinicId, x.BillId },
                        principalTable: "Bills",
                        principalColumns: new[] { "ClinicId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_UpiOrder_Clinics_ClinicId",
                        column: x => x.ClinicId,
                        principalTable: "Clinics",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "UpiAudit",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ClinicId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    At = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Actor = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Evidence = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UpiAudit", x => x.Id);
                    table.ForeignKey(
                        name: "FK_UpiAudit_Clinics_ClinicId",
                        column: x => x.ClinicId,
                        principalTable: "Clinics",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_UpiAudit_UpiOrder_ClinicId_OrderId",
                        columns: x => new { x.ClinicId, x.OrderId },
                        principalTable: "UpiOrder",
                        principalColumns: new[] { "ClinicId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_UpiAudit_ClinicId_OrderId",
                table: "UpiAudit",
                columns: new[] { "ClinicId", "OrderId" });

            migrationBuilder.CreateIndex(
                name: "IX_UpiOrder_ClinicId_BillId",
                table: "UpiOrder",
                columns: new[] { "ClinicId", "BillId" });

            migrationBuilder.CreateIndex(
                name: "IX_UpiOrder_ClinicId_RequestId",
                table: "UpiOrder",
                columns: new[] { "ClinicId", "RequestId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_UpiOrder_RefundUtr",
                table: "UpiOrder",
                column: "RefundUtr",
                unique: true,
                filter: "[RefundUtr] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_UpiOrder_Utr",
                table: "UpiOrder",
                column: "Utr",
                unique: true,
                filter: "[Utr] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MerchantSettings");

            migrationBuilder.DropTable(
                name: "UpiAudit");

            migrationBuilder.DropTable(
                name: "UpiOrder");
        }
    }
}
