using Microsoft.EntityFrameworkCore.Migrations;

namespace Minori.Api.Migrations;

public sealed partial class LinkedOverdrafts : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        ALTER TABLE product_balances DROP CONSTRAINT product_balances_minor_check;
        ALTER TABLE product_balances ADD CONSTRAINT product_balances_minor_check CHECK (minor BETWEEN -9007199254740991 AND 9007199254740991);
        CREATE FUNCTION minori_validate_overdraft() RETURNS trigger LANGUAGE plpgsql AS $$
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
        CREATE CONSTRAINT TRIGGER ck_overdraft_balance AFTER INSERT OR UPDATE OR DELETE ON product_balances DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION minori_validate_overdraft();
        CREATE CONSTRAINT TRIGGER ck_overdraft_product AFTER INSERT OR UPDATE OR DELETE ON financial_products DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION minori_validate_overdraft();
        CREATE CONSTRAINT TRIGGER ck_overdraft_credit AFTER INSERT OR UPDATE OR DELETE ON credit_limits DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION minori_validate_overdraft();
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        DROP TRIGGER ck_overdraft_balance ON product_balances;
        DROP TRIGGER ck_overdraft_product ON financial_products;
        DROP TRIGGER ck_overdraft_credit ON credit_limits;
        DROP FUNCTION minori_validate_overdraft();
        ALTER TABLE product_balances DROP CONSTRAINT product_balances_minor_check;
        ALTER TABLE product_balances ADD CONSTRAINT product_balances_minor_check CHECK (minor>=0);
        """);
}
