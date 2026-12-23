using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Minori.Api.Accounts;

namespace Minori.Api.Migrations;

[DbContext(typeof(MinoriDb))]
[Migration("20261223150000_ConfirmOkanameMovements")]
public sealed class ConfirmOkanameMovements : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        WITH confirmed AS (
          UPDATE transactions SET kind = CASE WHEN minor < 0 THEN 'expense' ELSE 'income' END
          WHERE source = 'okaname' AND kind = 'unclassified' RETURNING account_id
        )
        UPDATE financial_profiles SET "Revision" = "Revision" + 1
        WHERE "AccountId" IN (SELECT account_id FROM confirmed);
        ALTER TABLE transactions ADD CONSTRAINT ck_okaname_movements_confirmed
          CHECK (source <> 'okaname' OR kind <> 'unclassified');
        """);

    // Confirmed bank movements remain valid expense and income records on earlier versions.
    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql(
        "ALTER TABLE transactions DROP CONSTRAINT ck_okaname_movements_confirmed;");
}
