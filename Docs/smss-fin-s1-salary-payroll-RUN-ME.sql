-- =====================================================================================================================
-- RUN-ME: School finance, stages 1 and 2 = EMPLOYEE SALARY (revision history) and PAYROLL  (one self-contained file for pgAdmin's Query Tool; single transaction)
-- Design: Docs/school-finance-design.md and the owner's decisions of 5 Dec 2026. Deploy-order number 33.
--
-- WHAT IT DOES
--   tb_employees              gains ONE unique key (school_id, employee_id), so the new tables can reference an employee together with their school. No column is added: salary is never on tb_employees.
--   tb_employee_salaries      NEW: one row per salary revision (monthly amount + effective from). A row is never edited; a mistake is voided with a reason.
--   tb_salary_payments        NEW: one row per salary paid for one month. The amount paid and the salary figure are copied (locked). One ACTIVE row per employee per month (partial unique index).
--                             A payment is never deleted: it is voided with who, when and why.
--
-- PRE-CHECK (violators): none possible (employee_id is already the primary key; the tables are new). Existing employees are untouched and start as "salary not set".
--
-- BEFORE YOU RUN IT
--   1. TAKE A pg_dump BACKUP FIRST, e.g.:  pg_dump -h localhost -U postgres -Fc -f smss-db-before-fin-s1.dump smss-db
--   2. Make sure you are connected to the RIGHT database: the script prints current_database() first.
--   DEPLOY ORDER: before the API build that contains school finance stage 1.
--
-- RE-RUNNING IT: safe; a second run changes nothing and prints "ALREADY MIGRATED: nothing changed".
-- HOW TO ROLL BACK (only while no salary data matters): DROP TABLE tb_salary_payments; DROP TABLE tb_employee_salaries; ALTER TABLE tb_employees DROP CONSTRAINT uq_tb_employees_school_employee;
-- =====================================================================================================================

BEGIN;

CREATE TEMP TABLE _fin1_state  (migrating boolean NOT NULL) ON COMMIT DROP;
CREATE TEMP TABLE _fin1_before (employees bigint, fingerprint text) ON COMMIT DROP;

DO $fin1$
DECLARE
    v_mig boolean;
BEGIN
    RAISE NOTICE 'Connected to database: %   (server port %, user %)', current_database(), inet_server_port(), current_user;
    RAISE NOTICE 'If this is not the database you meant to change, run ROLLBACK now.';
    IF to_regclass('public.tb_employees') IS NULL OR to_regclass('public.tb_schools') IS NULL OR to_regclass('public.tb_users') IS NULL THEN
        RAISE EXCEPTION 'A table school finance hangs on is missing. Nothing was changed.';
    END IF;

    v_mig := to_regclass('public.tb_employee_salaries') IS NULL OR to_regclass('public.tb_salary_payments') IS NULL;
    INSERT INTO _fin1_state VALUES (v_mig);
    IF NOT v_mig THEN
        RAISE NOTICE 'ALREADY MIGRATED: nothing changed';
        RETURN;
    END IF;

    INSERT INTO _fin1_before SELECT count(*), coalesce(md5(string_agg(e::text, E'\n' ORDER BY e.employee_id)), '') FROM public.tb_employees e;
    RAISE NOTICE 'PRE-CHECK: % employees exist; no violators are possible.', (SELECT employees FROM _fin1_before);
END
$fin1$;

DO $fin1u$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_tb_employees_school_employee') THEN
        ALTER TABLE public.tb_employees ADD CONSTRAINT uq_tb_employees_school_employee UNIQUE (school_id, employee_id);
    END IF;
END
$fin1u$;

CREATE TABLE IF NOT EXISTS public.tb_employee_salaries (
    salary_id        bigint         GENERATED ALWAYS AS IDENTITY,
    school_id        varchar(100)   NOT NULL,
    employee_id      varchar(20)    NOT NULL,
    monthly_amount   numeric(12,2)  NOT NULL,
    effective_from   date           NOT NULL,
    note             varchar(500)   NULL,
    status           varchar(20)    NOT NULL DEFAULT 'Active',
    voided_by        bigint         NULL,
    voided_at        timestamptz    NULL,
    void_reason      varchar(500)   NULL,
    recorded_by      bigint         NOT NULL,
    created_at       timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_employee_salaries_pkey PRIMARY KEY (salary_id),
    CONSTRAINT uq_tb_employee_salaries_owner UNIQUE (school_id, employee_id, salary_id),
    CONSTRAINT fk_tb_employee_salaries_school      FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_employee_salaries_employee    FOREIGN KEY (school_id, employee_id) REFERENCES public.tb_employees (school_id, employee_id),
    CONSTRAINT fk_tb_employee_salaries_recorded_by FOREIGN KEY (recorded_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT fk_tb_employee_salaries_voided_by   FOREIGN KEY (voided_by)   REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_employee_salaries_amount CHECK (monthly_amount > 0),
    CONSTRAINT chk_tb_employee_salaries_status CHECK (status IN ('Active', 'Voided')),
    CONSTRAINT chk_tb_employee_salaries_void CHECK (
        status <> 'Voided' OR (voided_by IS NOT NULL AND voided_at IS NOT NULL AND void_reason IS NOT NULL AND btrim(void_reason) <> ''))
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tb_employee_salaries_one_per_date
    ON public.tb_employee_salaries (school_id, employee_id, effective_from) WHERE status = 'Active';
CREATE INDEX IF NOT EXISTS idx_tb_employee_salaries_employee ON public.tb_employee_salaries (school_id, employee_id, effective_from DESC);

CREATE TABLE IF NOT EXISTS public.tb_salary_payments (
    salary_payment_id  bigint         GENERATED ALWAYS AS IDENTITY,
    school_id          varchar(100)   NOT NULL,
    employee_id        varchar(20)    NOT NULL,
    period_month       integer        NOT NULL,
    period_year        integer        NOT NULL,
    salary_id          bigint         NOT NULL,            -- the revision that was in force
    salary_amount      numeric(12,2)  NOT NULL,            -- that revision's figure, copied
    amount             numeric(12,2)  NOT NULL,            -- what was paid: locked here for good
    difference_note    varchar(500)   NULL,
    payment_date       date           NOT NULL,
    payment_mode       varchar(30)    NOT NULL,
    reference          varchar(100)   NULL,
    voucher_number     varchar(30)    NOT NULL,
    remarks            varchar(500)   NULL,
    status             varchar(20)    NOT NULL DEFAULT 'Active',
    voided_by          bigint         NULL,
    voided_at          timestamptz    NULL,
    void_reason        varchar(500)   NULL,
    recorded_by        bigint         NOT NULL,
    created_at         timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at         timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_salary_payments_pkey PRIMARY KEY (salary_payment_id),
    CONSTRAINT uq_tb_salary_payments_voucher UNIQUE (school_id, voucher_number),
    CONSTRAINT fk_tb_salary_payments_school      FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_salary_payments_employee    FOREIGN KEY (school_id, employee_id) REFERENCES public.tb_employees (school_id, employee_id),
    CONSTRAINT fk_tb_salary_payments_salary      FOREIGN KEY (school_id, employee_id, salary_id) REFERENCES public.tb_employee_salaries (school_id, employee_id, salary_id),
    CONSTRAINT fk_tb_salary_payments_recorded_by FOREIGN KEY (recorded_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT fk_tb_salary_payments_voided_by   FOREIGN KEY (voided_by)   REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_salary_payments_month  CHECK (period_month BETWEEN 1 AND 12),
    CONSTRAINT chk_tb_salary_payments_year   CHECK (period_year BETWEEN 2000 AND 2100),
    CONSTRAINT chk_tb_salary_payments_amount CHECK (amount > 0 AND salary_amount > 0),
    CONSTRAINT chk_tb_salary_payments_difference CHECK (amount = salary_amount OR (difference_note IS NOT NULL AND btrim(difference_note) <> '')),
    CONSTRAINT chk_tb_salary_payments_mode   CHECK (payment_mode IN ('Cash', 'UPI', 'Bank Transfer', 'Cheque')),
    CONSTRAINT chk_tb_salary_payments_status CHECK (status IN ('Active', 'Voided')),
    CONSTRAINT chk_tb_salary_payments_void CHECK (
        status <> 'Voided' OR (voided_by IS NOT NULL AND voided_at IS NOT NULL AND void_reason IS NOT NULL AND btrim(void_reason) <> ''))
);
-- the double-payment guard: one ACTIVE payment per employee per month; a voided month can be paid again
CREATE UNIQUE INDEX IF NOT EXISTS uq_tb_salary_payments_one_active_per_month
    ON public.tb_salary_payments (school_id, employee_id, period_year, period_month) WHERE status = 'Active';
CREATE INDEX IF NOT EXISTS idx_tb_salary_payments_date   ON public.tb_salary_payments (school_id, payment_date);
CREATE INDEX IF NOT EXISTS idx_tb_salary_payments_period ON public.tb_salary_payments (school_id, period_year, period_month);

DO $fin1v$
DECLARE
    b _fin1_before;
    f text;
BEGIN
    IF NOT (SELECT migrating FROM _fin1_state) THEN RETURN; END IF;
    SELECT * INTO b FROM _fin1_before;
    SELECT coalesce(md5(string_agg(e::text, E'\n' ORDER BY e.employee_id)), '') INTO f FROM public.tb_employees e;
    IF (SELECT count(*) FROM public.tb_employees) <> b.employees OR f <> b.fingerprint THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: an employee row changed. Everything is rolled back.';
    END IF;
    IF (SELECT count(*) FROM public.tb_employee_salaries) <> 0 OR (SELECT count(*) FROM public.tb_salary_payments) <> 0
       OR to_regclass('public.uq_tb_salary_payments_one_active_per_month') IS NULL OR to_regclass('public.uq_tb_employee_salaries_one_per_date') IS NULL THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: the tables are not as designed. Everything is rolled back.';
    END IF;
    RAISE NOTICE 'VERIFIED: % employees unchanged (fingerprint identical); the two salary tables exist, empty, with their unique indexes.', b.employees;
END
$fin1v$;

COMMIT;

SELECT (SELECT count(*) FROM public.tb_employee_salaries) AS salary_revisions, (SELECT count(*) FROM public.tb_salary_payments) AS salary_payments;
