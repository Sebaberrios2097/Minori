using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Minori.Api.Accounts;

namespace Minori.Api.Migrations;

[DbContext(typeof(MinoriDb))]
[Migration("20261223130000_OkanameLedger")]
public sealed class OkanameLedger : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE financial_products ADD COLUMN okaname_key text, ADD COLUMN observed_at timestamptz,
          ADD COLUMN artwork_url text, ADD COLUMN calculated_balance boolean;
        ALTER TABLE transactions ADD COLUMN okaname_key text, ADD COLUMN billing_status text;
        CREATE UNIQUE INDEX ux_financial_products_okaname ON financial_products (account_id,okaname_key) WHERE okaname_key IS NOT NULL;
        CREATE UNIQUE INDEX ux_transactions_okaname ON transactions (account_id,okaname_key) WHERE okaname_key IS NOT NULL;
        CREATE OR REPLACE FUNCTION minori_validate_overdraft() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE owner uuid;
        BEGIN
          owner := CASE WHEN TG_OP='DELETE' THEN OLD.account_id ELSE NEW.account_id END;
          IF EXISTS (
            SELECT 1 FROM product_balances b JOIN financial_products p ON p.account_id=b.account_id AND p.id=b.product_id
            WHERE b.account_id=owner AND b.minor<0 AND (p.type<>'depositary' OR ((p.source<>'okaname' OR p.okaname_key IS NULL) AND NOT EXISTS (
              SELECT 1 FROM financial_products l JOIN credit_limits c ON c.account_id=l.account_id AND c.product_id=l.id
              WHERE l.account_id=owner AND l.type='credit-line' AND l.active AND l.linked_deposit_account_id=p.id AND c.currency=b.currency
            )))
          ) THEN RAISE EXCEPTION 'Negative balance requires an observed account or a linked credit line in the same currency' USING ERRCODE='23514'; END IF;
          RETURN NULL;
        END; $$;
        ALTER FUNCTION minori_read_finance(uuid) RENAME TO minori_read_finance_before_okaname;
        ALTER FUNCTION minori_write_finance(uuid,jsonb) RENAME TO minori_write_finance_before_okaname;
        CREATE FUNCTION minori_write_finance(owner uuid,payload jsonb) RETURNS void LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM minori_write_finance_before_okaname(owner,payload);
          UPDATE financial_products p SET okaname_key=j->>'okanameKey', observed_at=(j->>'observedAt')::timestamptz,
            artwork_url=j->>'artworkUrl', calculated_balance=(j->>'calculatedBalance')::boolean
          FROM jsonb_array_elements(payload->'products') j WHERE p.account_id=owner AND p.id=j->>'id'
            AND (p.okaname_key,p.observed_at,p.artwork_url,p.calculated_balance) IS DISTINCT FROM
                (j->>'okanameKey',(j->>'observedAt')::timestamptz,j->>'artworkUrl',(j->>'calculatedBalance')::boolean);
          UPDATE transactions t SET okaname_key=j->>'okanameKey', billing_status=j->>'billingStatus'
          FROM jsonb_array_elements(payload->'transactions') j WHERE t.account_id=owner AND t.id=j->>'id'
            AND (t.okaname_key,t.billing_status) IS DISTINCT FROM (j->>'okanameKey',j->>'billingStatus');
        END; $$;
        CREATE FUNCTION minori_read_finance(owner uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
          WITH base AS (SELECT minori_read_finance_before_okaname(owner) AS d)
          SELECT d || jsonb_build_object(
            'products', (SELECT coalesce(jsonb_agg(j || jsonb_strip_nulls(jsonb_build_object('okanameKey',p.okaname_key,
              'observedAt',p.observed_at,'artworkUrl',p.artwork_url,'calculatedBalance',p.calculated_balance)) ORDER BY n),'[]'::jsonb)
              FROM jsonb_array_elements(d->'products') WITH ORDINALITY a(j,n) JOIN financial_products p ON p.account_id=owner AND p.id=j->>'id'),
            'transactions', (SELECT coalesce(jsonb_agg(j || jsonb_strip_nulls(jsonb_build_object('okanameKey',t.okaname_key,
              'billingStatus',t.billing_status)) ORDER BY n),'[]'::jsonb)
              FROM jsonb_array_elements(d->'transactions') WITH ORDINALITY a(j,n) JOIN transactions t ON t.account_id=owner AND t.id=j->>'id'))
          FROM base;
        $$;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP FUNCTION minori_read_finance(uuid);
        DROP FUNCTION minori_write_finance(uuid,jsonb);
        ALTER FUNCTION minori_read_finance_before_okaname(uuid) RENAME TO minori_read_finance;
        ALTER FUNCTION minori_write_finance_before_okaname(uuid,jsonb) RENAME TO minori_write_finance;
        CREATE OR REPLACE FUNCTION minori_validate_overdraft() RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE owner uuid;
        BEGIN
          owner := CASE WHEN TG_OP='DELETE' THEN OLD.account_id ELSE NEW.account_id END;
          IF EXISTS (
            SELECT 1 FROM product_balances b JOIN financial_products p ON p.account_id=b.account_id AND p.id=b.product_id
            WHERE b.account_id=owner AND b.minor<0 AND (p.type<>'depositary' OR NOT EXISTS (
              SELECT 1 FROM financial_products l JOIN credit_limits c ON c.account_id=l.account_id AND c.product_id=l.id
              WHERE l.account_id=owner AND l.type='credit-line' AND l.active AND l.linked_deposit_account_id=p.id AND c.currency=b.currency
            ))
          ) THEN RAISE EXCEPTION 'Negative balance requires a linked credit line in the same currency' USING ERRCODE='23514'; END IF;
          RETURN NULL;
        END; $$;
        ALTER TABLE financial_products DROP COLUMN okaname_key, DROP COLUMN observed_at, DROP COLUMN artwork_url, DROP COLUMN calculated_balance;
        ALTER TABLE transactions DROP COLUMN okaname_key, DROP COLUMN billing_status;
        """);
}
