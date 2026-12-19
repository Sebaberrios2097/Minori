using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Minori.Api.Migrations;

public partial class NormalizeFinance : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        using var resource = typeof(NormalizeFinance).Assembly.GetManifestResourceStream("Minori.Api.Migrations.NormalizeFinance.sql")
            ?? throw new InvalidOperationException("Normalized finance migration resource missing.");
        using var reader = new StreamReader(resource);
        migrationBuilder.Sql(reader.ReadToEnd());
        migrationBuilder.DropColumn(name: "DataJson", table: "financial_profiles");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Reconstruct the old aggregate before removing relational rows.
        migrationBuilder.AddColumn<string>(name: "DataJson", table: "financial_profiles", type: "jsonb", nullable: true);
        migrationBuilder.Sql("""
            UPDATE financial_profiles SET "DataJson" = minori_read_finance("AccountId");
            ALTER TABLE financial_profiles ALTER COLUMN "DataJson" SET NOT NULL;
            DROP FUNCTION minori_read_finance(uuid);
            DROP FUNCTION minori_write_finance(uuid, jsonb);
            DROP TABLE financial_preferences, commitment_schedules, commitment_due_items,
                commitments, transactions, categories, financial_instruments, credit_statement_amounts,
                credit_statements, current_statement_amounts, product_appearances,
                credit_limits, product_balances, financial_products;
            """);
    }
}
