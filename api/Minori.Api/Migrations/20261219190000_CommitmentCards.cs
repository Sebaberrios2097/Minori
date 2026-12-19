using Microsoft.EntityFrameworkCore.Migrations;

namespace Minori.Api.Migrations;

public sealed partial class CommitmentCards : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE commitments ADD COLUMN card_product_id text,
          ADD CONSTRAINT fk_commitment_card FOREIGN KEY (account_id,card_product_id)
          REFERENCES financial_products(account_id,id) DEFERRABLE INITIALLY DEFERRED;
        CREATE INDEX ix_commitments_card ON commitments(account_id,card_product_id);
        ALTER FUNCTION minori_write_finance(uuid,jsonb) RENAME TO minori_write_finance_card_status;
        ALTER FUNCTION minori_read_finance(uuid) RENAME TO minori_read_finance_card_status;
        CREATE FUNCTION minori_write_finance(owner uuid,payload jsonb) RETURNS void LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM minori_write_finance_card_status(owner,payload);
          UPDATE commitments c SET card_product_id=j->>'cardProductId'
            FROM jsonb_array_elements(payload->'commitments') j WHERE c.account_id=owner AND c.id=j->>'id';
        END; $$;
        CREATE FUNCTION minori_read_finance(owner uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
          WITH base AS (SELECT minori_read_finance_card_status(owner) AS d)
          SELECT d || jsonb_build_object('commitments',
            (SELECT coalesce(jsonb_agg(j || jsonb_strip_nulls(jsonb_build_object('cardProductId',c.card_product_id)) ORDER BY n),'[]'::jsonb)
             FROM jsonb_array_elements(d->'commitments') WITH ORDINALITY a(j,n) JOIN commitments c ON c.account_id=owner AND c.id=j->>'id')) FROM base;
        $$;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP FUNCTION minori_read_finance(uuid);
        DROP FUNCTION minori_write_finance(uuid,jsonb);
        ALTER FUNCTION minori_read_finance_card_status(uuid) RENAME TO minori_read_finance;
        ALTER FUNCTION minori_write_finance_card_status(uuid,jsonb) RENAME TO minori_write_finance;
        DROP INDEX ix_commitments_card;
        ALTER TABLE commitments DROP CONSTRAINT fk_commitment_card,DROP COLUMN card_product_id;
        """);
}
