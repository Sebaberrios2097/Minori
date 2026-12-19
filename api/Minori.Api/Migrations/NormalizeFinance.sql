-- Normalized financial storage. JSON is only a transient command/read representation.
CREATE TABLE financial_products (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    id text NOT NULL,
    name text NOT NULL,
    country text NOT NULL,
    type text NOT NULL,
    source text NOT NULL,
    active boolean NOT NULL,
    alias text,
    institution_code text,
    institution_name text,
    account_kind text,
    last4 text,
    card_brand text,
    linked_deposit_account_id text,
    billing_day integer,
    payment_day integer,
    next_billing_date date,
    last_billing_date date,
    payment_due_date date,
    next_payment_due_date date,
    system_managed boolean,
    has_statement_amounts boolean NOT NULL,
    has_statement_history boolean NOT NULL,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, id ),
    FOREIGN KEY (account_id, linked_deposit_account_id) REFERENCES financial_products(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    CHECK (billing_day BETWEEN 1 AND 31),
    CHECK (payment_day BETWEEN 1 AND 31)
);

CREATE TABLE product_balances (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    product_id text NOT NULL,
    currency text NOT NULL,
    minor bigint NOT NULL,
    PRIMARY KEY (account_id, product_id ),
    FOREIGN KEY (account_id, product_id) REFERENCES financial_products(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    CHECK (minor >= 0)
);

CREATE TABLE credit_limits (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    product_id text NOT NULL,
    currency text NOT NULL,
    limit_minor bigint NOT NULL,
    used_minor bigint NOT NULL,
    available_minor bigint NOT NULL,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, product_id, currency ),
    FOREIGN KEY (account_id, product_id) REFERENCES financial_products(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    CHECK (limit_minor >= 0),
    CHECK (used_minor >= 0),
    CHECK (available_minor = greatest(0, limit_minor - used_minor))
);

CREATE TABLE product_appearances (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    product_id text NOT NULL,
    background_color text,
    accent_color text,
    text_color text,
    text_color_mode text,
    pattern text,
    PRIMARY KEY (account_id, product_id ),
    FOREIGN KEY (account_id, product_id) REFERENCES financial_products(account_id, id) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE current_statement_amounts (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    product_id text NOT NULL,
    currency text NOT NULL,
    billed_minor bigint NOT NULL,
    minimum_payment_minor bigint,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, product_id, currency ),
    FOREIGN KEY (account_id, product_id) REFERENCES financial_products(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    CHECK (billed_minor >= 0),
    CHECK (minimum_payment_minor >= 0)
);

CREATE TABLE credit_statements (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    product_id text NOT NULL,
    billing_date date NOT NULL,
    due_date date,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, product_id, billing_date ),
    FOREIGN KEY (account_id, product_id) REFERENCES financial_products(account_id, id) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE credit_statement_amounts (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    product_id text NOT NULL,
    billing_date date NOT NULL,
    currency text NOT NULL,
    billed_minor bigint NOT NULL,
    minimum_payment_minor bigint,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, product_id, billing_date, currency ),
    FOREIGN KEY (account_id, product_id, billing_date) REFERENCES credit_statements(account_id, product_id, billing_date) DEFERRABLE INITIALLY DEFERRED,
    CHECK (billed_minor >= 0),
    CHECK (minimum_payment_minor >= 0)
);

CREATE TABLE financial_instruments (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    id text NOT NULL,
    product_id text NOT NULL,
    type text NOT NULL,
    name text NOT NULL,
    last4 text,
    brand text,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, id ),
    FOREIGN KEY (account_id, product_id) REFERENCES financial_products(account_id, id) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE categories (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    id text NOT NULL,
    name text NOT NULL,
    color text NOT NULL,
    uses text NOT NULL,
    parent_id text,
    icon text,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, id ),
    FOREIGN KEY (account_id, parent_id) REFERENCES categories(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    CHECK (parent_id IS DISTINCT FROM id)
);

CREATE TABLE transactions (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    id text NOT NULL,
    product_id text NOT NULL,
    name text NOT NULL,
    description text NOT NULL,
    currency text NOT NULL,
    minor bigint NOT NULL,
    date date NOT NULL,
    kind text NOT NULL,
    source text NOT NULL,
    note text,
    category_id text,
    counterpart_id text,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, id ),
    FOREIGN KEY (account_id, product_id) REFERENCES financial_products(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (account_id, category_id) REFERENCES categories(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (account_id, counterpart_id) REFERENCES transactions(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    CHECK (minor <> 0)
);

CREATE TABLE commitments (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    id text NOT NULL,
    name text NOT NULL,
    direction text NOT NULL,
    currency text NOT NULL,
    type text NOT NULL,
    description text,
    category_id text,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, id ),
    FOREIGN KEY (account_id, category_id) REFERENCES categories(account_id, id) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE commitment_due_items (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    commitment_id text NOT NULL,
    id text NOT NULL,
    date date,
    amount_minor bigint NOT NULL,
    paid_minor bigint NOT NULL,
    position bigint NOT NULL,
    PRIMARY KEY (account_id, commitment_id, id ),
    FOREIGN KEY (account_id, commitment_id) REFERENCES commitments(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    CHECK (amount_minor > 0),
    CHECK (paid_minor >= 0)
);

CREATE TABLE commitment_schedules (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    commitment_id text NOT NULL,
    first_date date NOT NULL,
    frequency_every integer NOT NULL,
    frequency_unit text NOT NULL,
    end_kind text NOT NULL,
    end_count integer,
    end_date date,
    PRIMARY KEY (account_id, commitment_id ),
    FOREIGN KEY (account_id, commitment_id) REFERENCES commitments(account_id, id) DEFERRABLE INITIALLY DEFERRED,
    CHECK (frequency_every > 0),
    CHECK ((end_kind = 'count' AND end_count IS NOT NULL) OR (end_kind = 'date' AND end_date IS NOT NULL))
);

CREATE TABLE financial_preferences (
    account_id uuid NOT NULL REFERENCES financial_profiles("AccountId") ON DELETE CASCADE,
    default_movement_product_id text NOT NULL,
    PRIMARY KEY (account_id ),
    FOREIGN KEY (account_id, default_movement_product_id) REFERENCES financial_products(account_id, id) DEFERRABLE INITIALLY DEFERRED
);

CREATE UNIQUE INDEX ux_financial_products_cash ON financial_products(account_id) WHERE type = 'cash';
CREATE INDEX ix_transactions_date ON transactions(account_id, date);
CREATE INDEX ix_transactions_product_date ON transactions(account_id, product_id, date);
CREATE INDEX ix_transactions_category ON transactions(account_id, category_id);
CREATE INDEX ix_categories_parent ON categories(account_id, parent_id);
CREATE INDEX ix_commitment_due_date ON commitment_due_items(account_id, date);
CREATE INDEX ix_commitments_category ON commitments(account_id, category_id);

CREATE FUNCTION minori_write_finance(owner uuid, payload jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    WITH incoming (account_id, id, name, country, type, source, active, alias, institution_code, institution_name, account_kind, last4, card_brand, linked_deposit_account_id, billing_day, payment_day, next_billing_date, last_billing_date, payment_due_date, next_payment_due_date, system_managed, has_statement_amounts, has_statement_history, position) AS MATERIALIZED (
        SELECT owner, (p.j->>'id')::text, (p.j->>'name')::text, (p.j->>'country')::text, (p.j->>'type')::text, (p.j->>'source')::text, (p.j->>'active')::boolean, (p.j->>'alias')::text, (p.j->>'institutionCode')::text, (p.j->>'institutionName')::text, (p.j->>'accountKind')::text, (p.j->>'last4')::text, (p.j->>'cardBrand')::text, (p.j->>'linkedDepositAccountId')::text, (p.j->>'billingDay')::integer, (p.j->>'paymentDay')::integer, (p.j->>'nextBillingDate')::date, (p.j->>'lastBillingDate')::date, (p.j->>'paymentDueDate')::date, (p.j->>'nextPaymentDueDate')::date, (p.j->>'systemManaged')::boolean, p.j ? 'statementAmounts', p.j ? 'statementHistory', p.n
        FROM jsonb_array_elements(payload->'products') WITH ORDINALITY p(j,n)
    ), written AS (
        INSERT INTO financial_products (account_id, id, name, country, type, source, active, alias, institution_code, institution_name, account_kind, last4, card_brand, linked_deposit_account_id, billing_day, payment_day, next_billing_date, last_billing_date, payment_due_date, next_payment_due_date, system_managed, has_statement_amounts, has_statement_history, position) SELECT * FROM incoming
        ON CONFLICT (account_id, id) DO UPDATE SET name=EXCLUDED.name, country=EXCLUDED.country, type=EXCLUDED.type, source=EXCLUDED.source, active=EXCLUDED.active, alias=EXCLUDED.alias, institution_code=EXCLUDED.institution_code, institution_name=EXCLUDED.institution_name, account_kind=EXCLUDED.account_kind, last4=EXCLUDED.last4, card_brand=EXCLUDED.card_brand, linked_deposit_account_id=EXCLUDED.linked_deposit_account_id, billing_day=EXCLUDED.billing_day, payment_day=EXCLUDED.payment_day, next_billing_date=EXCLUDED.next_billing_date, last_billing_date=EXCLUDED.last_billing_date, payment_due_date=EXCLUDED.payment_due_date, next_payment_due_date=EXCLUDED.next_payment_due_date, system_managed=EXCLUDED.system_managed, has_statement_amounts=EXCLUDED.has_statement_amounts, has_statement_history=EXCLUDED.has_statement_history, position=EXCLUDED.position
        WHERE (financial_products.name, financial_products.country, financial_products.type, financial_products.source, financial_products.active, financial_products.alias, financial_products.institution_code, financial_products.institution_name, financial_products.account_kind, financial_products.last4, financial_products.card_brand, financial_products.linked_deposit_account_id, financial_products.billing_day, financial_products.payment_day, financial_products.next_billing_date, financial_products.last_billing_date, financial_products.payment_due_date, financial_products.next_payment_due_date, financial_products.system_managed, financial_products.has_statement_amounts, financial_products.has_statement_history, financial_products.position) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.country, EXCLUDED.type, EXCLUDED.source, EXCLUDED.active, EXCLUDED.alias, EXCLUDED.institution_code, EXCLUDED.institution_name, EXCLUDED.account_kind, EXCLUDED.last4, EXCLUDED.card_brand, EXCLUDED.linked_deposit_account_id, EXCLUDED.billing_day, EXCLUDED.payment_day, EXCLUDED.next_billing_date, EXCLUDED.last_billing_date, EXCLUDED.payment_due_date, EXCLUDED.next_payment_due_date, EXCLUDED.system_managed, EXCLUDED.has_statement_amounts, EXCLUDED.has_statement_history, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM financial_products old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.id=old.id);

    WITH incoming (account_id, product_id, currency, minor) AS MATERIALIZED (
        SELECT owner, p.j->>'id', (x.j->>'currency')::text, (x.j->>'minor')::bigint
        FROM jsonb_array_elements(payload->'products') WITH ORDINALITY p(j,n) CROSS JOIN LATERAL (SELECT p.j->'availableBalance' AS j WHERE p.j ? 'availableBalance') x
    ), written AS (
        INSERT INTO product_balances (account_id, product_id, currency, minor) SELECT * FROM incoming
        ON CONFLICT (account_id, product_id) DO UPDATE SET currency=EXCLUDED.currency, minor=EXCLUDED.minor
        WHERE (product_balances.currency, product_balances.minor) IS DISTINCT FROM (EXCLUDED.currency, EXCLUDED.minor)
        RETURNING 1
    )
    DELETE FROM product_balances old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.product_id=old.product_id);

    WITH incoming (account_id, product_id, currency, limit_minor, used_minor, available_minor, position) AS MATERIALIZED (
        SELECT owner, p.j->>'id', (x.j->>'currency')::text, (x.j->>'limitMinor')::bigint, (x.j->>'usedMinor')::bigint, (x.j->>'availableMinor')::bigint, x.n
        FROM jsonb_array_elements(payload->'products') WITH ORDINALITY p(j,n) CROSS JOIN LATERAL jsonb_array_elements(p.j->'creditBalances') WITH ORDINALITY x(j,n)
    ), written AS (
        INSERT INTO credit_limits (account_id, product_id, currency, limit_minor, used_minor, available_minor, position) SELECT * FROM incoming
        ON CONFLICT (account_id, product_id, currency) DO UPDATE SET limit_minor=EXCLUDED.limit_minor, used_minor=EXCLUDED.used_minor, available_minor=EXCLUDED.available_minor, position=EXCLUDED.position
        WHERE (credit_limits.limit_minor, credit_limits.used_minor, credit_limits.available_minor, credit_limits.position) IS DISTINCT FROM (EXCLUDED.limit_minor, EXCLUDED.used_minor, EXCLUDED.available_minor, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM credit_limits old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.product_id=old.product_id AND i.currency=old.currency);

    WITH incoming (account_id, product_id, background_color, accent_color, text_color, text_color_mode, pattern) AS MATERIALIZED (
        SELECT owner, p.j->>'id', (x.j->>'backgroundColor')::text, (x.j->>'accentColor')::text, (x.j->>'textColor')::text, (x.j->>'textColorMode')::text, (x.j->>'pattern')::text
        FROM jsonb_array_elements(payload->'products') WITH ORDINALITY p(j,n) CROSS JOIN LATERAL (SELECT p.j->'appearance' AS j WHERE p.j ? 'appearance') x
    ), written AS (
        INSERT INTO product_appearances (account_id, product_id, background_color, accent_color, text_color, text_color_mode, pattern) SELECT * FROM incoming
        ON CONFLICT (account_id, product_id) DO UPDATE SET background_color=EXCLUDED.background_color, accent_color=EXCLUDED.accent_color, text_color=EXCLUDED.text_color, text_color_mode=EXCLUDED.text_color_mode, pattern=EXCLUDED.pattern
        WHERE (product_appearances.background_color, product_appearances.accent_color, product_appearances.text_color, product_appearances.text_color_mode, product_appearances.pattern) IS DISTINCT FROM (EXCLUDED.background_color, EXCLUDED.accent_color, EXCLUDED.text_color, EXCLUDED.text_color_mode, EXCLUDED.pattern)
        RETURNING 1
    )
    DELETE FROM product_appearances old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.product_id=old.product_id);

    WITH incoming (account_id, product_id, currency, billed_minor, minimum_payment_minor, position) AS MATERIALIZED (
        SELECT owner, p.j->>'id', (x.j->>'currency')::text, (x.j->>'billedMinor')::bigint, (x.j->>'minimumPaymentMinor')::bigint, x.n
        FROM jsonb_array_elements(payload->'products') WITH ORDINALITY p(j,n) CROSS JOIN LATERAL jsonb_array_elements(p.j->'statementAmounts') WITH ORDINALITY x(j,n)
    ), written AS (
        INSERT INTO current_statement_amounts (account_id, product_id, currency, billed_minor, minimum_payment_minor, position) SELECT * FROM incoming
        ON CONFLICT (account_id, product_id, currency) DO UPDATE SET billed_minor=EXCLUDED.billed_minor, minimum_payment_minor=EXCLUDED.minimum_payment_minor, position=EXCLUDED.position
        WHERE (current_statement_amounts.billed_minor, current_statement_amounts.minimum_payment_minor, current_statement_amounts.position) IS DISTINCT FROM (EXCLUDED.billed_minor, EXCLUDED.minimum_payment_minor, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM current_statement_amounts old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.product_id=old.product_id AND i.currency=old.currency);

    WITH incoming (account_id, product_id, billing_date, due_date, position) AS MATERIALIZED (
        SELECT owner, p.j->>'id', (h.j->>'billingDate')::date, (h.j->>'dueDate')::date, h.n
        FROM jsonb_array_elements(payload->'products') WITH ORDINALITY p(j,n) CROSS JOIN LATERAL jsonb_array_elements(p.j->'statementHistory') WITH ORDINALITY h(j,n)
    ), written AS (
        INSERT INTO credit_statements (account_id, product_id, billing_date, due_date, position) SELECT * FROM incoming
        ON CONFLICT (account_id, product_id, billing_date) DO UPDATE SET due_date=EXCLUDED.due_date, position=EXCLUDED.position
        WHERE (credit_statements.due_date, credit_statements.position) IS DISTINCT FROM (EXCLUDED.due_date, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM credit_statements old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.product_id=old.product_id AND i.billing_date=old.billing_date);

    WITH incoming (account_id, product_id, billing_date, currency, billed_minor, minimum_payment_minor, position) AS MATERIALIZED (
        SELECT owner, p.j->>'id', (h.j->>'billingDate')::date, (x.j->>'currency')::text, (x.j->>'billedMinor')::bigint, (x.j->>'minimumPaymentMinor')::bigint, x.n
        FROM jsonb_array_elements(payload->'products') WITH ORDINALITY p(j,n) CROSS JOIN LATERAL jsonb_array_elements(p.j->'statementHistory') WITH ORDINALITY h(j,n) CROSS JOIN LATERAL jsonb_array_elements(h.j->'amounts') WITH ORDINALITY x(j,n)
    ), written AS (
        INSERT INTO credit_statement_amounts (account_id, product_id, billing_date, currency, billed_minor, minimum_payment_minor, position) SELECT * FROM incoming
        ON CONFLICT (account_id, product_id, billing_date, currency) DO UPDATE SET billed_minor=EXCLUDED.billed_minor, minimum_payment_minor=EXCLUDED.minimum_payment_minor, position=EXCLUDED.position
        WHERE (credit_statement_amounts.billed_minor, credit_statement_amounts.minimum_payment_minor, credit_statement_amounts.position) IS DISTINCT FROM (EXCLUDED.billed_minor, EXCLUDED.minimum_payment_minor, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM credit_statement_amounts old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.product_id=old.product_id AND i.billing_date=old.billing_date AND i.currency=old.currency);

    WITH incoming (account_id, id, product_id, type, name, last4, brand, position) AS MATERIALIZED (
        SELECT owner, (x.j->>'id')::text, (x.j->>'productId')::text, (x.j->>'type')::text, (x.j->>'name')::text, (x.j->>'last4')::text, (x.j->>'brand')::text, x.n
        FROM jsonb_array_elements(payload->'instruments') WITH ORDINALITY x(j,n)
    ), written AS (
        INSERT INTO financial_instruments (account_id, id, product_id, type, name, last4, brand, position) SELECT * FROM incoming
        ON CONFLICT (account_id, id) DO UPDATE SET product_id=EXCLUDED.product_id, type=EXCLUDED.type, name=EXCLUDED.name, last4=EXCLUDED.last4, brand=EXCLUDED.brand, position=EXCLUDED.position
        WHERE (financial_instruments.product_id, financial_instruments.type, financial_instruments.name, financial_instruments.last4, financial_instruments.brand, financial_instruments.position) IS DISTINCT FROM (EXCLUDED.product_id, EXCLUDED.type, EXCLUDED.name, EXCLUDED.last4, EXCLUDED.brand, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM financial_instruments old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.id=old.id);

    WITH incoming (account_id, id, name, color, uses, parent_id, icon, position) AS MATERIALIZED (
        SELECT owner, (x.j->>'id')::text, (x.j->>'name')::text, (x.j->>'color')::text, (x.j->>'uses')::text, (x.j->>'parentId')::text, (x.j->>'icon')::text, x.n
        FROM jsonb_array_elements(payload->'categories') WITH ORDINALITY x(j,n)
    ), written AS (
        INSERT INTO categories (account_id, id, name, color, uses, parent_id, icon, position) SELECT * FROM incoming
        ON CONFLICT (account_id, id) DO UPDATE SET name=EXCLUDED.name, color=EXCLUDED.color, uses=EXCLUDED.uses, parent_id=EXCLUDED.parent_id, icon=EXCLUDED.icon, position=EXCLUDED.position
        WHERE (categories.name, categories.color, categories.uses, categories.parent_id, categories.icon, categories.position) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.color, EXCLUDED.uses, EXCLUDED.parent_id, EXCLUDED.icon, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM categories old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.id=old.id);

    WITH incoming (account_id, id, product_id, name, description, currency, minor, date, kind, source, note, category_id, counterpart_id, position) AS MATERIALIZED (
        SELECT owner, (x.j->>'id')::text, (x.j->>'productId')::text, (x.j->>'name')::text, (x.j->>'description')::text, x.j->'amount'->>'currency', (x.j->'amount'->>'minor')::bigint, (x.j->>'date')::date, (x.j->>'kind')::text, (x.j->>'source')::text, (x.j->>'note')::text, (x.j->>'categoryId')::text, (x.j->>'counterpartId')::text, x.n
        FROM jsonb_array_elements(payload->'transactions') WITH ORDINALITY x(j,n)
    ), written AS (
        INSERT INTO transactions (account_id, id, product_id, name, description, currency, minor, date, kind, source, note, category_id, counterpart_id, position) SELECT * FROM incoming
        ON CONFLICT (account_id, id) DO UPDATE SET product_id=EXCLUDED.product_id, name=EXCLUDED.name, description=EXCLUDED.description, currency=EXCLUDED.currency, minor=EXCLUDED.minor, date=EXCLUDED.date, kind=EXCLUDED.kind, source=EXCLUDED.source, note=EXCLUDED.note, category_id=EXCLUDED.category_id, counterpart_id=EXCLUDED.counterpart_id, position=EXCLUDED.position
        WHERE (transactions.product_id, transactions.name, transactions.description, transactions.currency, transactions.minor, transactions.date, transactions.kind, transactions.source, transactions.note, transactions.category_id, transactions.counterpart_id, transactions.position) IS DISTINCT FROM (EXCLUDED.product_id, EXCLUDED.name, EXCLUDED.description, EXCLUDED.currency, EXCLUDED.minor, EXCLUDED.date, EXCLUDED.kind, EXCLUDED.source, EXCLUDED.note, EXCLUDED.category_id, EXCLUDED.counterpart_id, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM transactions old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.id=old.id);

    WITH incoming (account_id, id, name, direction, currency, type, description, category_id, position) AS MATERIALIZED (
        SELECT owner, (c.j->>'id')::text, (c.j->>'name')::text, (c.j->>'direction')::text, (c.j->>'currency')::text, (c.j->>'type')::text, (c.j->>'description')::text, (c.j->>'categoryId')::text, c.n
        FROM jsonb_array_elements(payload->'commitments') WITH ORDINALITY c(j,n)
    ), written AS (
        INSERT INTO commitments (account_id, id, name, direction, currency, type, description, category_id, position) SELECT * FROM incoming
        ON CONFLICT (account_id, id) DO UPDATE SET name=EXCLUDED.name, direction=EXCLUDED.direction, currency=EXCLUDED.currency, type=EXCLUDED.type, description=EXCLUDED.description, category_id=EXCLUDED.category_id, position=EXCLUDED.position
        WHERE (commitments.name, commitments.direction, commitments.currency, commitments.type, commitments.description, commitments.category_id, commitments.position) IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.direction, EXCLUDED.currency, EXCLUDED.type, EXCLUDED.description, EXCLUDED.category_id, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM commitments old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.id=old.id);

    WITH incoming (account_id, commitment_id, id, date, amount_minor, paid_minor, position) AS MATERIALIZED (
        SELECT owner, c.j->>'id', (x.j->>'id')::text, (x.j->>'date')::date, (x.j->>'amountMinor')::bigint, (x.j->>'paidMinor')::bigint, x.n
        FROM jsonb_array_elements(payload->'commitments') WITH ORDINALITY c(j,n) CROSS JOIN LATERAL jsonb_array_elements(c.j->'dueItems') WITH ORDINALITY x(j,n)
    ), written AS (
        INSERT INTO commitment_due_items (account_id, commitment_id, id, date, amount_minor, paid_minor, position) SELECT * FROM incoming
        ON CONFLICT (account_id, commitment_id, id) DO UPDATE SET date=EXCLUDED.date, amount_minor=EXCLUDED.amount_minor, paid_minor=EXCLUDED.paid_minor, position=EXCLUDED.position
        WHERE (commitment_due_items.date, commitment_due_items.amount_minor, commitment_due_items.paid_minor, commitment_due_items.position) IS DISTINCT FROM (EXCLUDED.date, EXCLUDED.amount_minor, EXCLUDED.paid_minor, EXCLUDED.position)
        RETURNING 1
    )
    DELETE FROM commitment_due_items old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.commitment_id=old.commitment_id AND i.id=old.id);

    WITH incoming (account_id, commitment_id, first_date, frequency_every, frequency_unit, end_kind, end_count, end_date) AS MATERIALIZED (
        SELECT owner, c.j->>'id', (x.j->>'firstDate')::date, (x.j->'frequency'->>'every')::integer, x.j->'frequency'->>'unit', x.j->'end'->>'kind', (x.j->'end'->>'count')::integer, (x.j->'end'->>'date')::date
        FROM jsonb_array_elements(payload->'commitments') WITH ORDINALITY c(j,n) CROSS JOIN LATERAL (SELECT c.j->'schedule' AS j WHERE c.j ? 'schedule') x
    ), written AS (
        INSERT INTO commitment_schedules (account_id, commitment_id, first_date, frequency_every, frequency_unit, end_kind, end_count, end_date) SELECT * FROM incoming
        ON CONFLICT (account_id, commitment_id) DO UPDATE SET first_date=EXCLUDED.first_date, frequency_every=EXCLUDED.frequency_every, frequency_unit=EXCLUDED.frequency_unit, end_kind=EXCLUDED.end_kind, end_count=EXCLUDED.end_count, end_date=EXCLUDED.end_date
        WHERE (commitment_schedules.first_date, commitment_schedules.frequency_every, commitment_schedules.frequency_unit, commitment_schedules.end_kind, commitment_schedules.end_count, commitment_schedules.end_date) IS DISTINCT FROM (EXCLUDED.first_date, EXCLUDED.frequency_every, EXCLUDED.frequency_unit, EXCLUDED.end_kind, EXCLUDED.end_count, EXCLUDED.end_date)
        RETURNING 1
    )
    DELETE FROM commitment_schedules old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id AND i.commitment_id=old.commitment_id);

    WITH incoming (account_id, default_movement_product_id) AS MATERIALIZED (
        SELECT owner, (x.j->>'defaultMovementProductId')::text
        FROM (SELECT payload AS j WHERE payload ? 'defaultMovementProductId') x
    ), written AS (
        INSERT INTO financial_preferences (account_id, default_movement_product_id) SELECT * FROM incoming
        ON CONFLICT (account_id) DO UPDATE SET default_movement_product_id=EXCLUDED.default_movement_product_id
        WHERE (financial_preferences.default_movement_product_id) IS DISTINCT FROM (EXCLUDED.default_movement_product_id)
        RETURNING 1
    )
    DELETE FROM financial_preferences old WHERE old.account_id = owner
        AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.account_id=old.account_id);
END;
$$;

CREATE FUNCTION minori_read_finance(owner uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
SELECT jsonb_build_object(
    'products', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', p.id, 'name', p.name, 'country', p.country, 'type', p.type, 'source', p.source, 'active', p.active, 'alias', p.alias, 'institutionCode', p.institution_code, 'institutionName', p.institution_name, 'accountKind', p.account_kind, 'last4', p.last4, 'cardBrand', p.card_brand, 'linkedDepositAccountId', p.linked_deposit_account_id, 'billingDay', p.billing_day, 'paymentDay', p.payment_day, 'nextBillingDate', p.next_billing_date, 'lastBillingDate', p.last_billing_date, 'paymentDueDate', p.payment_due_date, 'nextPaymentDueDate', p.next_payment_due_date, 'systemManaged', p.system_managed)) || jsonb_build_object('creditBalances', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('currency', l.currency, 'limitMinor', l.limit_minor, 'usedMinor', l.used_minor, 'availableMinor', l.available_minor)) ORDER BY l.position), '[]'::jsonb) FROM credit_limits l WHERE l.account_id=owner AND l.product_id=p.id)) || (CASE WHEN (SELECT jsonb_strip_nulls(jsonb_build_object('currency', b.currency, 'minor', b.minor)) FROM product_balances b WHERE b.account_id=owner AND b.product_id=p.id) IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('availableBalance', (SELECT jsonb_strip_nulls(jsonb_build_object('currency', b.currency, 'minor', b.minor)) FROM product_balances b WHERE b.account_id=owner AND b.product_id=p.id)) END) || (CASE WHEN (SELECT jsonb_strip_nulls(jsonb_build_object('backgroundColor', v.background_color, 'accentColor', v.accent_color, 'textColor', v.text_color, 'textColorMode', v.text_color_mode, 'pattern', v.pattern)) FROM product_appearances v WHERE v.account_id=owner AND v.product_id=p.id) IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('appearance', (SELECT jsonb_strip_nulls(jsonb_build_object('backgroundColor', v.background_color, 'accentColor', v.accent_color, 'textColor', v.text_color, 'textColorMode', v.text_color_mode, 'pattern', v.pattern)) FROM product_appearances v WHERE v.account_id=owner AND v.product_id=p.id)) END) || CASE WHEN p.has_statement_amounts THEN jsonb_build_object('statementAmounts', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('currency', a.currency, 'billedMinor', a.billed_minor, 'minimumPaymentMinor', a.minimum_payment_minor)) ORDER BY a.position), '[]'::jsonb) FROM current_statement_amounts a WHERE a.account_id=owner AND a.product_id=p.id)) ELSE '{}'::jsonb END || CASE WHEN p.has_statement_history THEN jsonb_build_object('statementHistory', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('billingDate', h.billing_date, 'dueDate', h.due_date)) || jsonb_build_object('amounts', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('currency', a.currency, 'billedMinor', a.billed_minor, 'minimumPaymentMinor', a.minimum_payment_minor)) ORDER BY a.position), '[]'::jsonb) FROM credit_statement_amounts a WHERE a.account_id=owner AND a.product_id=p.id AND a.billing_date=h.billing_date)) ORDER BY h.position), '[]'::jsonb) FROM credit_statements h WHERE h.account_id=owner AND h.product_id=p.id)) ELSE '{}'::jsonb END ORDER BY p.position), '[]'::jsonb) FROM financial_products p WHERE p.account_id=owner),
    'instruments', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i.id, 'productId', i.product_id, 'type', i.type, 'name', i.name, 'last4', i.last4, 'brand', i.brand)) ORDER BY i.position), '[]'::jsonb) FROM financial_instruments i WHERE i.account_id=owner),
    'categories', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', k.id, 'name', k.name, 'color', k.color, 'uses', k.uses, 'parentId', k.parent_id, 'icon', k.icon)) ORDER BY k.position), '[]'::jsonb) FROM categories k WHERE k.account_id=owner),
    'transactions', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', t.id, 'productId', t.product_id, 'name', t.name, 'description', t.description, 'date', t.date, 'kind', t.kind, 'source', t.source, 'note', t.note, 'categoryId', t.category_id, 'counterpartId', t.counterpart_id)) || jsonb_build_object('amount', jsonb_build_object('currency', t.currency, 'minor', t.minor)) ORDER BY t.position), '[]'::jsonb) FROM transactions t WHERE t.account_id=owner),
    'commitments', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', c.id, 'name', c.name, 'direction', c.direction, 'currency', c.currency, 'type', c.type, 'description', c.description, 'categoryId', c.category_id)) || jsonb_build_object('dueItems', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', d.id, 'amountMinor', d.amount_minor, 'paidMinor', d.paid_minor)) || jsonb_build_object('date', d.date) ORDER BY d.position), '[]'::jsonb) FROM commitment_due_items d WHERE d.account_id=owner AND d.commitment_id=c.id)) || (CASE WHEN (SELECT jsonb_build_object('firstDate', s.first_date, 'frequency', jsonb_build_object('every', s.frequency_every, 'unit', s.frequency_unit), 'end', jsonb_strip_nulls(jsonb_build_object('kind', s.end_kind, 'count', s.end_count, 'date', s.end_date))) FROM commitment_schedules s WHERE s.account_id=owner AND s.commitment_id=c.id) IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('schedule', (SELECT jsonb_build_object('firstDate', s.first_date, 'frequency', jsonb_build_object('every', s.frequency_every, 'unit', s.frequency_unit), 'end', jsonb_strip_nulls(jsonb_build_object('kind', s.end_kind, 'count', s.end_count, 'date', s.end_date))) FROM commitment_schedules s WHERE s.account_id=owner AND s.commitment_id=c.id)) END) ORDER BY c.position), '[]'::jsonb) FROM commitments c WHERE c.account_id=owner)
) || coalesce((SELECT jsonb_strip_nulls(jsonb_build_object('defaultMovementProductId', f.default_movement_product_id)) FROM financial_preferences f WHERE f.account_id=owner), '{}'::jsonb);
$$;

-- Import ALL existing profiles, keeping IDs, order, null due dates and revisions.
-- Exact round-trip validation is intentionally fail-closed before dropping the old column.
DO $$
DECLARE profile record;
BEGIN
    FOR profile IN SELECT "AccountId", "DataJson" FROM financial_profiles LOOP
        PERFORM minori_write_finance(profile."AccountId", profile."DataJson");
        IF minori_read_finance(profile."AccountId") IS DISTINCT FROM profile."DataJson" THEN
            RAISE EXCEPTION 'Financial profile migration failed round-trip validation';
        END IF;
    END LOOP;
END;
$$;
