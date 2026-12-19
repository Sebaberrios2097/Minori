-- Disposable database only, after migration. Roll back all test edits.
BEGIN;
DO $$
DECLARE a uuid := '00000000-0000-4000-8000-000000000001';
        b uuid := '00000000-0000-4000-8000-000000000002';
        original jsonb;
BEGIN
    original := minori_read_finance(a);
    IF (SELECT "Revision" FROM financial_profiles WHERE "AccountId"=a) <> 7 OR
       (SELECT count(*) FROM financial_products WHERE account_id=a) <> 4 OR
       (SELECT count(*) FROM transactions WHERE account_id=a) <> 2 OR
       (SELECT count(*) FROM credit_statement_amounts WHERE account_id=a) <> 1 OR
       (SELECT count(*) FROM commitment_due_items WHERE account_id=a AND date IS NULL) <> 1 OR
       (SELECT count(*) FROM financial_products WHERE account_id=b) <> 1 THEN
        RAISE EXCEPTION 'Migration counts or revision incorrect';
    END IF;
    PERFORM minori_write_finance(a, original);
    IF minori_read_finance(a) IS DISTINCT FROM original THEN RAISE EXCEPTION 'Write round-trip mismatch'; END IF;
    -- A category can be removed without deleting movements, once their references are removed.
    PERFORM minori_write_finance(a, jsonb_set(jsonb_set(jsonb_set(original,'{transactions}',
         (SELECT jsonb_agg(value - 'categoryId') FROM jsonb_array_elements(original->'transactions'))),
         '{commitments}',(SELECT jsonb_agg(value - 'categoryId') FROM jsonb_array_elements(original->'commitments'))),'{categories}','[]'));
    SET CONSTRAINTS ALL IMMEDIATE;
    IF (SELECT count(*) FROM transactions WHERE account_id=a) <> 2 OR EXISTS(SELECT 1 FROM categories WHERE account_id=a) THEN
        RAISE EXCEPTION 'Category removal destroyed movements'; END IF;
    BEGIN
        INSERT INTO financial_preferences(account_id, default_movement_product_id) VALUES(b,'card');
        RAISE EXCEPTION 'Cross-owner FK accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    DELETE FROM accounts WHERE "Id"=a;
    IF EXISTS (SELECT 1 FROM financial_products WHERE account_id=a) OR NOT EXISTS (SELECT 1 FROM financial_products WHERE account_id=b) THEN
        RAISE EXCEPTION 'Owner deletion or isolation failed'; END IF;
END;
$$;
ROLLBACK;
