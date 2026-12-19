using Microsoft.EntityFrameworkCore.Migrations;

namespace Minori.Api.Migrations;

public sealed partial class FlexibleSchedules : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE financial_products ADD COLUMN billing_mode text CHECK (billing_mode IN ('fixed','business','variable')),
            ADD COLUMN payment_mode text CHECK (payment_mode IN ('fixed','business','variable'));
        ALTER TABLE commitment_schedules DROP CONSTRAINT commitment_schedules_check;
        ALTER TABLE commitment_schedules ADD CONSTRAINT commitment_schedules_check CHECK (
            (end_kind='count' AND end_count IS NOT NULL) OR (end_kind='date' AND end_date IS NOT NULL) OR
            (end_kind='indefinite' AND end_count IS NULL));
        ALTER FUNCTION minori_write_finance(uuid,jsonb) RENAME TO minori_write_finance_flows;
        ALTER FUNCTION minori_read_finance(uuid) RENAME TO minori_read_finance_flows;
        CREATE FUNCTION minori_write_finance(owner uuid,payload jsonb) RETURNS void LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM minori_write_finance_flows(owner,payload);
          UPDATE financial_products p SET billing_mode=j->>'billingMode',payment_mode=j->>'paymentMode'
            FROM jsonb_array_elements(payload->'products') j WHERE p.account_id=owner AND p.id=j->>'id';
        END; $$;
        CREATE FUNCTION minori_read_finance(owner uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
          WITH base AS (SELECT minori_read_finance_flows(owner) AS d)
          SELECT d || jsonb_build_object('products',
             (SELECT coalesce(jsonb_agg(j || jsonb_strip_nulls(jsonb_build_object('billingMode',p.billing_mode,'paymentMode',p.payment_mode)) ORDER BY n),'[]'::jsonb)
              FROM jsonb_array_elements(d->'products') WITH ORDINALITY a(j,n) JOIN financial_products p ON p.account_id=owner AND p.id=j->>'id')) FROM base;
        $$;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE commitment_schedules DROP CONSTRAINT commitment_schedules_check;
        ALTER TABLE commitment_schedules ADD CONSTRAINT commitment_schedules_check CHECK (
            (end_kind='count' AND end_count IS NOT NULL) OR (end_kind='date' AND end_date IS NOT NULL));
        DROP FUNCTION minori_read_finance(uuid);
        DROP FUNCTION minori_write_finance(uuid,jsonb);
        ALTER FUNCTION minori_read_finance_flows(uuid) RENAME TO minori_read_finance;
        ALTER FUNCTION minori_write_finance_flows(uuid,jsonb) RENAME TO minori_write_finance;
        ALTER TABLE financial_products DROP COLUMN billing_mode,DROP COLUMN payment_mode;
        """);
}
