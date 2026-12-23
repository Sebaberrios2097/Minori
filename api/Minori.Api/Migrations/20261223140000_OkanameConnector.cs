using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Minori.Api.Accounts;

namespace Minori.Api.Migrations;

[DbContext(typeof(MinoriDb))]
[Migration("20261223140000_OkanameConnector")]
public sealed class OkanameConnector : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE okaname_connector_links (
          account_id uuid NOT NULL REFERENCES accounts("Id") ON DELETE CASCADE,
          environment text NOT NULL CHECK (environment = 'live'),
          intent_id uuid NOT NULL,
          created_at timestamptz NOT NULL DEFAULT now(),
          link_id uuid,
          institution_code text,
          encrypted_token text,
          completed_at timestamptz,
          PRIMARY KEY (account_id, environment, intent_id),
          CHECK ((link_id IS NULL AND institution_code IS NULL AND encrypted_token IS NULL AND completed_at IS NULL) OR
                 (link_id IS NOT NULL AND institution_code IS NOT NULL AND encrypted_token IS NOT NULL AND completed_at IS NOT NULL))
        );
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("DROP TABLE okaname_connector_links;");
}
