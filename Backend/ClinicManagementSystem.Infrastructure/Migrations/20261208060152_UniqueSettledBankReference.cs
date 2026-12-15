using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ClinicManagementSystem.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class UniqueSettledBankReference : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "SettledBankReference",
                table: "UpiAudit",
                type: "nvarchar(12)",
                maxLength: 12,
                nullable: true);

            migrationBuilder.Sql("""
                EXEC(N'UPDATE a SET SettledBankReference = CASE a.Action WHEN ''Verified'' THEN o.Utr ELSE o.RefundUtr END
                FROM UpiAudit a JOIN UpiOrder o ON o.Id = a.OrderId AND o.ClinicId = a.ClinicId
                WHERE a.Action IN (''Verified'', ''Refunded'')');
                """);

            migrationBuilder.CreateIndex(
                name: "IX_UpiAudit_SettledBankReference",
                table: "UpiAudit",
                column: "SettledBankReference",
                unique: true,
                filter: "[SettledBankReference] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_UpiAudit_SettledBankReference",
                table: "UpiAudit");

            migrationBuilder.DropColumn(
                name: "SettledBankReference",
                table: "UpiAudit");
        }
    }
}
