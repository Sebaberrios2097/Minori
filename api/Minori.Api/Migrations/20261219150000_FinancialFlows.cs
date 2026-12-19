using Microsoft.EntityFrameworkCore.Migrations;

namespace Minori.Api.Migrations;

public sealed partial class FinancialFlows : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE financial_products ADD COLUMN balance_reference_date date;
        ALTER TABLE transactions ADD COLUMN included_on_reference_date boolean,
            ADD COLUMN installment_count integer, ADD COLUMN installment_paid integer,
            ADD COLUMN financed_minor bigint, ADD COLUMN first_payment_date date,
            ADD COLUMN commitment_id text, ADD COLUMN linked_minor bigint, ADD COLUMN is_refund boolean;
        ALTER TABLE transactions ADD CONSTRAINT fk_transaction_commitment FOREIGN KEY (account_id, commitment_id)
            REFERENCES commitments(account_id,id) DEFERRABLE INITIALLY DEFERRED;
        ALTER TABLE transactions ADD CONSTRAINT ck_installment_plan CHECK (
            (installment_count IS NULL AND installment_paid IS NULL AND financed_minor IS NULL AND first_payment_date IS NULL) OR
            (installment_count IS NOT NULL AND installment_paid IS NOT NULL AND financed_minor IS NOT NULL AND first_payment_date IS NOT NULL
            AND installment_count BETWEEN 2 AND 120 AND installment_paid BETWEEN 0 AND installment_count AND financed_minor >= installment_count));
        ALTER TABLE transactions ADD CONSTRAINT ck_commitment_link CHECK (
            (commitment_id IS NULL AND linked_minor IS NULL AND is_refund IS NULL) OR
            (commitment_id IS NOT NULL AND linked_minor IS NOT NULL AND is_refund IS NOT NULL AND linked_minor > 0 AND linked_minor <= abs(minor)));
        CREATE INDEX ix_transactions_commitment ON transactions(account_id,commitment_id);
        ALTER FUNCTION minori_write_finance(uuid,jsonb) RENAME TO minori_write_finance_base;
        ALTER FUNCTION minori_read_finance(uuid) RENAME TO minori_read_finance_base;
        CREATE FUNCTION minori_write_finance(owner uuid,payload jsonb) RETURNS void LANGUAGE plpgsql AS $$
        BEGIN
          -- Clear links before the base writer updates transaction amounts; restore the validated links below.
          UPDATE transactions SET commitment_id=NULL,linked_minor=NULL,is_refund=NULL WHERE account_id=owner AND commitment_id IS NOT NULL;
          PERFORM minori_write_finance_base(owner,payload);
          UPDATE financial_products p SET balance_reference_date=(j->>'balanceReferenceDate')::date
            FROM jsonb_array_elements(payload->'products') j WHERE p.account_id=owner AND p.id=j->>'id';
          UPDATE transactions t SET included_on_reference_date=(j->>'includedOnReferenceDate')::boolean,
            installment_count=(j->'installmentPlan'->>'totalCount')::integer,
            installment_paid=(j->'installmentPlan'->>'paidCount')::integer,
            financed_minor=(j->'installmentPlan'->>'financedMinor')::bigint,
            first_payment_date=(j->'installmentPlan'->>'firstPaymentDate')::date,
            commitment_id=j->'commitmentLink'->>'commitmentId',
            linked_minor=(j->'commitmentLink'->>'minor')::bigint,
            is_refund=(j->'commitmentLink'->>'refund')::boolean
            FROM jsonb_array_elements(payload->'transactions') j WHERE t.account_id=owner AND t.id=j->>'id';
        END; $$;
        CREATE FUNCTION minori_read_finance(owner uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
          WITH base AS (SELECT minori_read_finance_base(owner) AS d)
          SELECT d || jsonb_build_object(
            'products', (SELECT coalesce(jsonb_agg(j || jsonb_strip_nulls(jsonb_build_object('balanceReferenceDate',p.balance_reference_date)) ORDER BY n),'[]'::jsonb)
              FROM jsonb_array_elements(d->'products') WITH ORDINALITY a(j,n) JOIN financial_products p ON p.account_id=owner AND p.id=j->>'id'),
            'transactions', (SELECT coalesce(jsonb_agg(j || jsonb_strip_nulls(jsonb_build_object(
              'includedOnReferenceDate',t.included_on_reference_date,
              'installmentPlan',CASE WHEN t.installment_count IS NOT NULL THEN jsonb_build_object('totalCount',t.installment_count,'paidCount',t.installment_paid,'financedMinor',t.financed_minor,'firstPaymentDate',t.first_payment_date) END,
              'commitmentLink',CASE WHEN t.commitment_id IS NOT NULL THEN jsonb_build_object('commitmentId',t.commitment_id,'minor',t.linked_minor,'refund',t.is_refund) END)) ORDER BY n),'[]'::jsonb)
              FROM jsonb_array_elements(d->'transactions') WITH ORDINALITY a(j,n) JOIN transactions t ON t.account_id=owner AND t.id=j->>'id')) FROM base;
        $$;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP FUNCTION minori_read_finance(uuid);
        DROP FUNCTION minori_write_finance(uuid,jsonb);
        ALTER FUNCTION minori_read_finance_base(uuid) RENAME TO minori_read_finance;
        ALTER FUNCTION minori_write_finance_base(uuid,jsonb) RENAME TO minori_write_finance;
        ALTER TABLE transactions DROP CONSTRAINT fk_transaction_commitment, DROP CONSTRAINT ck_installment_plan, DROP CONSTRAINT ck_commitment_link;
        DROP INDEX ix_transactions_commitment;
        ALTER TABLE transactions DROP COLUMN included_on_reference_date, DROP COLUMN installment_count, DROP COLUMN installment_paid,
            DROP COLUMN financed_minor, DROP COLUMN first_payment_date, DROP COLUMN commitment_id, DROP COLUMN linked_minor, DROP COLUMN is_refund;
        ALTER TABLE financial_products DROP COLUMN balance_reference_date;
        """);
}
