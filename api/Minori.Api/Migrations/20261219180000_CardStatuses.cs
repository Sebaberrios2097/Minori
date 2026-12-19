using Microsoft.EntityFrameworkCore.Migrations;

namespace Minori.Api.Migrations;

public sealed partial class CardStatuses : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE financial_products ADD COLUMN card_blocked boolean,
          ADD COLUMN card_delinquency text CHECK (card_delinquency IN ('automatic','overdue','current')),
          ADD CONSTRAINT ck_card_status_type CHECK (type='credit-card' OR (card_blocked IS NULL AND card_delinquency IS NULL));
        ALTER FUNCTION minori_write_finance(uuid,jsonb) RENAME TO minori_write_finance_schedules;
        ALTER FUNCTION minori_read_finance(uuid) RENAME TO minori_read_finance_schedules;
        CREATE FUNCTION minori_write_finance(owner uuid,payload jsonb) RETURNS void LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM minori_write_finance_schedules(owner,payload);
          UPDATE financial_products p SET card_blocked=(j->>'cardBlocked')::boolean,card_delinquency=j->>'cardDelinquency'
            FROM jsonb_array_elements(payload->'products') j WHERE p.account_id=owner AND p.id=j->>'id';
        END; $$;
        CREATE FUNCTION minori_read_finance(owner uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
          WITH base AS (SELECT minori_read_finance_schedules(owner) AS d)
          SELECT d || jsonb_build_object('products',
             (SELECT coalesce(jsonb_agg(j || jsonb_strip_nulls(jsonb_build_object('cardBlocked',p.card_blocked,'cardDelinquency',p.card_delinquency)) ORDER BY n),'[]'::jsonb)
              FROM jsonb_array_elements(d->'products') WITH ORDINALITY a(j,n) JOIN financial_products p ON p.account_id=owner AND p.id=j->>'id')) FROM base;
        $$;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP FUNCTION minori_read_finance(uuid);
        DROP FUNCTION minori_write_finance(uuid,jsonb);
        ALTER FUNCTION minori_read_finance_schedules(uuid) RENAME TO minori_read_finance;
        ALTER FUNCTION minori_write_finance_schedules(uuid,jsonb) RENAME TO minori_write_finance;
        ALTER TABLE financial_products DROP CONSTRAINT ck_card_status_type,DROP COLUMN card_blocked,DROP COLUMN card_delinquency;
        """);
}
