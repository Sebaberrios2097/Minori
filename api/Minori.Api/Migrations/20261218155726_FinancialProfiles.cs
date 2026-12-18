using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Minori.Api.Migrations
{
    /// <inheritdoc />
    public partial class FinancialProfiles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "financial_profiles",
                columns: table => new
                {
                    AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    Revision = table.Column<long>(type: "bigint", nullable: false),
                    DataJson = table.Column<string>(type: "jsonb", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_financial_profiles", x => x.AccountId);
                    table.CheckConstraint("CK_financial_profiles_revision", "\"Revision\" >= 0");
                    table.ForeignKey(
                        name: "FK_financial_profiles_accounts_AccountId",
                        column: x => x.AccountId,
                        principalTable: "accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "financial_profiles");
        }
    }
}
