using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Minori.Api.Accounts;

namespace Minori.Api.Migrations;

[DbContext(typeof(MinoriDb))]
[Migration("20261223160000_MovementAutomation")]
public sealed class MovementAutomation : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE movement_rules (
          account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
          id text NOT NULL,
          position bigint NOT NULL,
          rule jsonb NOT NULL CHECK (jsonb_typeof(rule) = 'object'),
          PRIMARY KEY (account_id, id)
        );
        ALTER TABLE transactions ADD COLUMN rules_locked boolean;
        ALTER FUNCTION minori_read_finance(uuid) RENAME TO minori_read_finance_before_rules;
        ALTER FUNCTION minori_write_finance(uuid,jsonb) RENAME TO minori_write_finance_before_rules;

        CREATE FUNCTION minori_write_finance(owner uuid,payload jsonb) RETURNS void LANGUAGE plpgsql AS $$
        BEGIN
          PERFORM minori_write_finance_before_rules(owner,payload);
          IF NOT payload ? 'movementRules' THEN RETURN; END IF;
          WITH incoming AS MATERIALIZED (
            SELECT owner AS account_id, j->>'id' AS id, position, j AS rule
            FROM jsonb_array_elements(coalesce(payload->'movementRules','[]'::jsonb)) WITH ORDINALITY a(j,position)
          ), written AS (
            INSERT INTO movement_rules (account_id,id,position,rule) SELECT account_id,id,position,rule FROM incoming
            ON CONFLICT (account_id,id) DO UPDATE SET position=EXCLUDED.position,rule=EXCLUDED.rule
            WHERE (movement_rules.position,movement_rules.rule) IS DISTINCT FROM (EXCLUDED.position,EXCLUDED.rule)
            RETURNING 1
          )
          DELETE FROM movement_rules r WHERE r.account_id=owner AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.id=r.id);
          UPDATE transactions t SET rules_locked=(j->>'rulesLocked')::boolean
          FROM jsonb_array_elements(payload->'transactions') j WHERE t.account_id=owner AND t.id=j->>'id'
            AND t.rules_locked IS DISTINCT FROM (j->>'rulesLocked')::boolean;
        END; $$;

        CREATE FUNCTION minori_read_finance(owner uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
          WITH base AS (SELECT minori_read_finance_before_rules(owner) AS d)
          SELECT d || jsonb_build_object(
            'movementRules', (SELECT coalesce(jsonb_agg(r.rule ORDER BY r.position),'[]'::jsonb) FROM movement_rules r WHERE r.account_id=owner),
            'transactions', (SELECT coalesce(jsonb_agg(j || jsonb_strip_nulls(jsonb_build_object('rulesLocked',t.rules_locked)) ORDER BY n),'[]'::jsonb)
              FROM jsonb_array_elements(d->'transactions') WITH ORDINALITY a(j,n) JOIN transactions t ON t.account_id=owner AND t.id=j->>'id'))
          FROM base;
        $$;
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP FUNCTION minori_read_finance(uuid);
        DROP FUNCTION minori_write_finance(uuid,jsonb);
        ALTER FUNCTION minori_read_finance_before_rules(uuid) RENAME TO minori_read_finance;
        ALTER FUNCTION minori_write_finance_before_rules(uuid,jsonb) RENAME TO minori_write_finance;
        ALTER TABLE transactions DROP COLUMN rules_locked;
        DROP TABLE movement_rules;
        """);
}
