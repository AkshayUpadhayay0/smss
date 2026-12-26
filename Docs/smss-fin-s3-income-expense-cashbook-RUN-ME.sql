-- =====================================================================================================================
-- RUN-ME: School finance, stages 3 and 4 = EXPENSES, OTHER INCOME and the CASH BOOK  (one self-contained file for pgAdmin's Query Tool; single transaction)
-- Design: Docs/school-finance-design.md sections 3 and 8. Deploy-order number 34. Needs script 33 first.
--
-- WHAT IT DOES: creates six NEW tables. No existing table or row is changed.
--   tb_finance_categories        the school's own expense and income categories (suggested names are added by the API, per school)
--   tb_school_expenses           one row per expense (EXP- voucher); amount, date, mode and category are never edited: void and enter again
--   tb_school_incomes            one row per other income (INC- voucher); fees are NOT here, they stay in tb_fee_payments
--   tb_finance_attachments       bill files of an expense (the file itself is in the private store)
--   tb_school_finance_settings   one row per school: opening cash and its date
--   tb_cash_transfers            cash deposited to bank / withdrawn from bank (TRF- voucher); no bank account master
-- The combined transactions list and the cash book are queries over these and the fee and salary tables: nothing is copied.
--
-- BEFORE YOU RUN IT
--   1. TAKE A pg_dump BACKUP FIRST, e.g.:  pg_dump -h localhost -U postgres -Fc -f smss-db-before-fin-s3.dump smss-db
--   2. Make sure you are connected to the RIGHT database: the script prints current_database() first.
--   DEPLOY ORDER: before the API build that contains school finance stage 3 (school registration writes the categories, so registration fails without it).
--
-- RE-RUNNING IT: safe; a second run changes nothing and prints "ALREADY MIGRATED: nothing changed".
-- HOW TO ROLL BACK (only while no finance data matters): DROP TABLE tb_cash_transfers, tb_school_finance_settings, tb_finance_attachments, tb_school_expenses, tb_school_incomes, tb_finance_categories;
-- =====================================================================================================================

BEGIN;

CREATE TEMP TABLE _fin3_state (migrating boolean NOT NULL) ON COMMIT DROP;

DO $fin3$
DECLARE
    v_mig boolean;
BEGIN
    RAISE NOTICE 'Connected to database: %   (server port %, user %)', current_database(), inet_server_port(), current_user;
    RAISE NOTICE 'If this is not the database you meant to change, run ROLLBACK now.';
    IF to_regclass('public.tb_schools') IS NULL OR to_regclass('public.tb_users') IS NULL OR to_regclass('public.tb_salary_payments') IS NULL THEN
        RAISE EXCEPTION 'A table this needs is missing (run script 33 first). Nothing was changed.';
    END IF;

    v_mig := to_regclass('public.tb_finance_categories') IS NULL OR to_regclass('public.tb_school_expenses') IS NULL OR to_regclass('public.tb_school_incomes') IS NULL
          OR to_regclass('public.tb_finance_attachments') IS NULL OR to_regclass('public.tb_school_finance_settings') IS NULL OR to_regclass('public.tb_cash_transfers') IS NULL;
    INSERT INTO _fin3_state VALUES (v_mig);
    IF NOT v_mig THEN RAISE NOTICE 'ALREADY MIGRATED: nothing changed'; END IF;
END
$fin3$;

CREATE TABLE IF NOT EXISTS public.tb_finance_categories (
    category_id    bigint        GENERATED ALWAYS AS IDENTITY,
    school_id      varchar(100)  NOT NULL,
    kind           varchar(10)   NOT NULL,
    category_name  varchar(100)  NOT NULL,
    isactive       boolean       NOT NULL DEFAULT TRUE,
    created_at     timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_finance_categories_pkey PRIMARY KEY (category_id),
    CONSTRAINT uq_tb_finance_categories_owner UNIQUE (school_id, category_id, kind),
    CONSTRAINT fk_tb_finance_categories_school FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    CONSTRAINT chk_tb_finance_categories_kind CHECK (kind IN ('EXPENSE', 'INCOME')),
    CONSTRAINT chk_tb_finance_categories_name CHECK (btrim(category_name) <> ''),
    -- salaries are paid through payroll: an expense category for them would count the same money twice
    CONSTRAINT chk_tb_finance_categories_no_salary CHECK (kind <> 'EXPENSE' OR lower(btrim(category_name)) NOT IN ('salary', 'salaries'))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tb_finance_categories_name ON public.tb_finance_categories (school_id, kind, lower(category_name));

CREATE TABLE IF NOT EXISTS public.tb_school_expenses (
    expense_id      bigint         GENERATED ALWAYS AS IDENTITY,
    school_id       varchar(100)   NOT NULL,
    expense_date    date           NOT NULL,
    category_id     bigint         NOT NULL,
    category_kind   varchar(10)    NOT NULL DEFAULT 'EXPENSE',
    amount          numeric(12,2)  NOT NULL,
    paid_to         varchar(200)   NULL,
    description     varchar(1000)  NOT NULL,
    payment_mode    varchar(30)    NOT NULL,
    reference       varchar(100)   NULL,
    voucher_number  varchar(30)    NOT NULL,
    request_id      uuid           NOT NULL,
    status          varchar(20)    NOT NULL DEFAULT 'Active',
    voided_by       bigint         NULL,
    voided_at       timestamptz    NULL,
    void_reason     varchar(500)   NULL,
    recorded_by     bigint         NOT NULL,
    created_at      timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_school_expenses_pkey PRIMARY KEY (expense_id),
    CONSTRAINT uq_tb_school_expenses_owner UNIQUE (school_id, expense_id),
    CONSTRAINT uq_tb_school_expenses_voucher UNIQUE (school_id, voucher_number),
    CONSTRAINT uq_tb_school_expenses_request UNIQUE (school_id, request_id),
    CONSTRAINT fk_tb_school_expenses_school      FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_school_expenses_category    FOREIGN KEY (school_id, category_id, category_kind) REFERENCES public.tb_finance_categories (school_id, category_id, kind),
    CONSTRAINT fk_tb_school_expenses_recorded_by FOREIGN KEY (recorded_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT fk_tb_school_expenses_voided_by   FOREIGN KEY (voided_by)   REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_school_expenses_kind   CHECK (category_kind = 'EXPENSE'),
    CONSTRAINT chk_tb_school_expenses_amount CHECK (amount > 0),
    CONSTRAINT chk_tb_school_expenses_mode   CHECK (payment_mode IN ('Cash', 'Cheque', 'UPI', 'Card', 'Bank Transfer', 'Online')),
    CONSTRAINT chk_tb_school_expenses_status CHECK (status IN ('Active', 'Voided')),
    CONSTRAINT chk_tb_school_expenses_void CHECK (
        status <> 'Voided' OR (voided_by IS NOT NULL AND voided_at IS NOT NULL AND void_reason IS NOT NULL AND btrim(void_reason) <> ''))
);
CREATE INDEX IF NOT EXISTS idx_tb_school_expenses_date     ON public.tb_school_expenses (school_id, expense_date);
CREATE INDEX IF NOT EXISTS idx_tb_school_expenses_category ON public.tb_school_expenses (school_id, category_id);

CREATE TABLE IF NOT EXISTS public.tb_school_incomes (
    income_id       bigint         GENERATED ALWAYS AS IDENTITY,
    school_id       varchar(100)   NOT NULL,
    income_date     date           NOT NULL,
    category_id     bigint         NOT NULL,
    category_kind   varchar(10)    NOT NULL DEFAULT 'INCOME',
    amount          numeric(12,2)  NOT NULL,
    received_from   varchar(200)   NULL,
    description     varchar(1000)  NOT NULL,
    payment_mode    varchar(30)    NOT NULL,
    reference       varchar(100)   NULL,
    voucher_number  varchar(30)    NOT NULL,
    request_id      uuid           NOT NULL,
    status          varchar(20)    NOT NULL DEFAULT 'Active',
    voided_by       bigint         NULL,
    voided_at       timestamptz    NULL,
    void_reason     varchar(500)   NULL,
    recorded_by     bigint         NOT NULL,
    created_at      timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_school_incomes_pkey PRIMARY KEY (income_id),
    CONSTRAINT uq_tb_school_incomes_voucher UNIQUE (school_id, voucher_number),
    CONSTRAINT uq_tb_school_incomes_request UNIQUE (school_id, request_id),
    CONSTRAINT fk_tb_school_incomes_school      FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_school_incomes_category    FOREIGN KEY (school_id, category_id, category_kind) REFERENCES public.tb_finance_categories (school_id, category_id, kind),
    CONSTRAINT fk_tb_school_incomes_recorded_by FOREIGN KEY (recorded_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT fk_tb_school_incomes_voided_by   FOREIGN KEY (voided_by)   REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_school_incomes_kind   CHECK (category_kind = 'INCOME'),
    CONSTRAINT chk_tb_school_incomes_amount CHECK (amount > 0),
    CONSTRAINT chk_tb_school_incomes_mode   CHECK (payment_mode IN ('Cash', 'Cheque', 'UPI', 'Card', 'Bank Transfer', 'Online')),
    CONSTRAINT chk_tb_school_incomes_status CHECK (status IN ('Active', 'Voided')),
    CONSTRAINT chk_tb_school_incomes_void CHECK (
        status <> 'Voided' OR (voided_by IS NOT NULL AND voided_at IS NOT NULL AND void_reason IS NOT NULL AND btrim(void_reason) <> ''))
);
CREATE INDEX IF NOT EXISTS idx_tb_school_incomes_date     ON public.tb_school_incomes (school_id, income_date);
CREATE INDEX IF NOT EXISTS idx_tb_school_incomes_category ON public.tb_school_incomes (school_id, category_id);

CREATE TABLE IF NOT EXISTS public.tb_finance_attachments (
    attachment_id  bigint        GENERATED ALWAYS AS IDENTITY,
    school_id      varchar(100)  NOT NULL,
    expense_id     bigint        NOT NULL,
    storage_key    varchar(500)  NOT NULL,
    file_name      varchar(255)  NOT NULL,
    content_type   varchar(100)  NOT NULL,
    file_size      bigint        NOT NULL,
    uploaded_by    bigint        NOT NULL,
    uploaded_at    timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    removed_by     bigint        NULL,
    removed_at     timestamptz   NULL,
    CONSTRAINT tb_finance_attachments_pkey PRIMARY KEY (attachment_id),
    CONSTRAINT fk_tb_finance_attachments_school      FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_finance_attachments_expense     FOREIGN KEY (school_id, expense_id) REFERENCES public.tb_school_expenses (school_id, expense_id),
    CONSTRAINT fk_tb_finance_attachments_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT fk_tb_finance_attachments_removed_by  FOREIGN KEY (removed_by)  REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_finance_attachments_removed CHECK ((removed_by IS NULL) = (removed_at IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_tb_finance_attachments_expense ON public.tb_finance_attachments (school_id, expense_id);

CREATE TABLE IF NOT EXISTS public.tb_school_finance_settings (
    school_id     varchar(100)   NOT NULL,
    opening_cash  numeric(12,2)  NOT NULL,
    opening_date  date           NOT NULL,
    recorded_by   bigint         NOT NULL,
    created_at    timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at    timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_school_finance_settings_pkey PRIMARY KEY (school_id),
    CONSTRAINT fk_tb_school_finance_settings_school      FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_school_finance_settings_recorded_by FOREIGN KEY (recorded_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_school_finance_settings_cash CHECK (opening_cash >= 0)
);

CREATE TABLE IF NOT EXISTS public.tb_cash_transfers (
    transfer_id     bigint         GENERATED ALWAYS AS IDENTITY,
    school_id       varchar(100)   NOT NULL,
    transfer_date   date           NOT NULL,
    direction       varchar(20)    NOT NULL,
    amount          numeric(12,2)  NOT NULL,
    reference       varchar(100)   NULL,
    note            varchar(500)   NULL,
    voucher_number  varchar(30)    NOT NULL,
    request_id      uuid           NOT NULL,
    status          varchar(20)    NOT NULL DEFAULT 'Active',
    voided_by       bigint         NULL,
    voided_at       timestamptz    NULL,
    void_reason     varchar(500)   NULL,
    recorded_by     bigint         NOT NULL,
    created_at      timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_cash_transfers_pkey PRIMARY KEY (transfer_id),
    CONSTRAINT uq_tb_cash_transfers_voucher UNIQUE (school_id, voucher_number),
    CONSTRAINT uq_tb_cash_transfers_request UNIQUE (school_id, request_id),
    CONSTRAINT fk_tb_cash_transfers_school      FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_cash_transfers_recorded_by FOREIGN KEY (recorded_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT fk_tb_cash_transfers_voided_by   FOREIGN KEY (voided_by)   REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_cash_transfers_direction CHECK (direction IN ('CASH_TO_BANK', 'BANK_TO_CASH')),
    CONSTRAINT chk_tb_cash_transfers_amount CHECK (amount > 0),
    CONSTRAINT chk_tb_cash_transfers_status CHECK (status IN ('Active', 'Voided')),
    CONSTRAINT chk_tb_cash_transfers_void CHECK (
        status <> 'Voided' OR (voided_by IS NOT NULL AND voided_at IS NOT NULL AND void_reason IS NOT NULL AND btrim(void_reason) <> ''))
);
CREATE INDEX IF NOT EXISTS idx_tb_cash_transfers_date ON public.tb_cash_transfers (school_id, transfer_date);

DO $fin3v$
BEGIN
    IF NOT (SELECT migrating FROM _fin3_state) THEN RETURN; END IF;
    IF to_regclass('public.uq_tb_finance_categories_name') IS NULL
       OR (SELECT count(*) FROM public.tb_finance_categories) <> 0 OR (SELECT count(*) FROM public.tb_school_expenses) <> 0
       OR (SELECT count(*) FROM public.tb_school_incomes) <> 0 OR (SELECT count(*) FROM public.tb_cash_transfers) <> 0 THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: the tables are not as designed. Everything is rolled back.';
    END IF;
    RAISE NOTICE 'VERIFIED: the six finance tables exist and are empty; no existing table was changed.';
END
$fin3v$;

COMMIT;

SELECT (SELECT count(*) FROM public.tb_finance_categories) AS categories, (SELECT count(*) FROM public.tb_school_expenses) AS expenses,
       (SELECT count(*) FROM public.tb_school_incomes) AS incomes, (SELECT count(*) FROM public.tb_cash_transfers) AS transfers;
