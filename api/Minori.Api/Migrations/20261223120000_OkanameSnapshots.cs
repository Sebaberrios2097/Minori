using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Minori.Api.Accounts;

namespace Minori.Api.Migrations;

[DbContext(typeof(MinoriDb))]
[Migration("20261223120000_OkanameSnapshots")]
public sealed class OkanameSnapshots : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE okaname_snapshots (
          account_id uuid NOT NULL REFERENCES accounts("Id") ON DELETE CASCADE,
          environment text NOT NULL CHECK (environment IN ('test', 'live')),
          institution text NOT NULL,
          requested_at timestamptz NOT NULL,
          payload jsonb NOT NULL,
          PRIMARY KEY (account_id, environment, institution)
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE okaname_snapshots;");
}
