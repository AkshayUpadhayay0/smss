-- =====================================================================================================================
-- RUN-ME: School finance, stage 6 = FEE REFUNDS and the SALARY-SLIP SNAPSHOT  (one self-contained file for pgAdmin's Query Tool; single transaction)
-- Design: Docs/school-finance-design.md sections 3, 5.7 and the owner's decisions of 8 and 9 Dec 2026. Deploy-order number 36. Needs scripts 33 and 34 first.
--
-- WHAT IT DOES
--   1. Creates ONE new table, tb_fee_refunds: a refund is its own money-out entry (RFD- voucher) linked to a fee payment. It never edits the payment,
--      its allocations or the student's dues. Amount, date and mode are never edited: void with a reason.
--   2. Adds two NULLABLE columns to tb_salary_payments: employee_name_snapshot and designation_snapshot (the employee's name and designation AT THE TIME
--      the salary was paid; salary slips print from them). Rows paid before this script have none: they are given the employee's CURRENT name and designation,
--      only where the column is still empty, so a second run never overwrites a snapshot. New payments write the snapshot themselves.
--   No fee table (tb_fee_payments, tb_fee_payment_allocations, tb_student_fee_dues) is touched. The script prints a fingerprint of each before and after and
--   refuses (rolls back) if one differs, and does the same for every column of tb_salary_payments except the two new ones.
--
-- BEFORE YOU RUN IT
--   1. TAKE A pg_dump BACKUP FIRST, e.g.:  pg_dump -h localhost -U postgres -Fc -f smss-db-before-fin-s6.dump smss-db
--   2. Make sure you are connected to the RIGHT database: the script prints current_database() first.
--   DEPLOY ORDER: before the API build that contains stage 6 (that build reads tb_fee_refunds and the two snapshot columns).
--
-- RE-RUNNING IT: safe; a second run changes nothing and prints "ALREADY MIGRATED: nothing changed".
-- HOW TO ROLL BACK (only while no refund matters): DROP TABLE public.tb_fee_refunds;
--                                                  ALTER TABLE public.tb_salary_payments DROP COLUMN employee_name_snapshot, DROP COLUMN designation_snapshot;
-- =====================================================================================================================

BEGIN;

CREATE TEMP TABLE _fin6_state  (migrating boolean NOT NULL) ON COMMIT DROP;
CREATE TEMP TABLE _fin6_before (what text PRIMARY KEY, rows bigint, fingerprint text) ON COMMIT DROP;

DO $fin6$
DECLARE
    v_mig boolean;
BEGIN
    RAISE NOTICE 'Connected to database: %   (server port %, user %)', current_database(), inet_server_port(), current_user;
    RAISE NOTICE 'If this is not the database you meant to change, run ROLLBACK now.';
    IF to_regclass('public.tb_schools') IS NULL OR to_regclass('public.tb_users') IS NULL OR to_regclass('public.tb_students') IS NULL
       OR to_regclass('public.tb_fee_payments') IS NULL OR to_regclass('public.tb_salary_payments') IS NULL OR to_regclass('public.tb_cash_transfers') IS NULL THEN
        RAISE EXCEPTION 'A table this needs is missing (run scripts 33 and 34 first). Nothing was changed.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tb_fee_payments'::regclass AND conname = 'uq_tb_fee_payments_school_payment') THEN
        RAISE EXCEPTION 'tb_fee_payments has no unique (school_id, payment_id): the refund table cannot be linked to it. Nothing was changed.';
    END IF;

    v_mig := to_regclass('public.tb_fee_refunds') IS NULL
          OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_salary_payments' AND column_name = 'employee_name_snapshot')
          OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_salary_payments' AND column_name = 'designation_snapshot');
    INSERT INTO _fin6_state VALUES (v_mig);
    IF NOT v_mig THEN RAISE NOTICE 'ALREADY MIGRATED: nothing changed'; RETURN; END IF;

    -- fingerprints of what must not change
    INSERT INTO _fin6_before SELECT 'tb_fee_payments',            count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_fee_payments t;
    INSERT INTO _fin6_before SELECT 'tb_fee_payment_allocations', count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_fee_payment_allocations t;
    INSERT INTO _fin6_before SELECT 'tb_student_fee_dues',        count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_student_fee_dues t;
    INSERT INTO _fin6_before SELECT 'tb_salary_payments',         count(*),
        coalesce(md5(string_agg((to_jsonb(t) - 'employee_name_snapshot' - 'designation_snapshot')::text, E'\n' ORDER BY (to_jsonb(t) - 'employee_name_snapshot' - 'designation_snapshot')::text)), '')
        FROM public.tb_salary_payments t;
    RAISE NOTICE 'BEFORE: % fee payments, % salary payments.',
        (SELECT rows FROM _fin6_before WHERE what = 'tb_fee_payments'), (SELECT rows FROM _fin6_before WHERE what = 'tb_salary_payments');
END
$fin6$;

CREATE TABLE IF NOT EXISTS public.tb_fee_refunds (
    refund_id       bigint         GENERATED ALWAYS AS IDENTITY,
    school_id       varchar(100)   NOT NULL,
    payment_id      bigint         NOT NULL,
    student_id      varchar(20)    NOT NULL,
    amount          numeric(12,2)  NOT NULL,
    refund_date     date           NOT NULL,
    payment_mode    varchar(30)    NOT NULL,
    reference       varchar(100)   NULL,
    reason          varchar(500)   NOT NULL,
    voucher_number  varchar(30)    NOT NULL,
    request_id      uuid           NOT NULL,
    status          varchar(20)    NOT NULL DEFAULT 'Active',
    voided_by       bigint         NULL,
    voided_at       timestamptz    NULL,
    void_reason     varchar(500)   NULL,
    recorded_by     bigint         NOT NULL,
    created_at      timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      timestamptz    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_fee_refunds_pkey PRIMARY KEY (refund_id),
    CONSTRAINT uq_tb_fee_refunds_voucher UNIQUE (school_id, voucher_number),
    CONSTRAINT uq_tb_fee_refunds_request UNIQUE (school_id, request_id),
    CONSTRAINT fk_tb_fee_refunds_school      FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    -- the payment must be the same school's: the database itself refuses a cross-school link
    CONSTRAINT fk_tb_fee_refunds_payment     FOREIGN KEY (school_id, payment_id) REFERENCES public.tb_fee_payments (school_id, payment_id),
    CONSTRAINT fk_tb_fee_refunds_student     FOREIGN KEY (student_id) REFERENCES public.tb_students (student_id),
    CONSTRAINT fk_tb_fee_refunds_recorded_by FOREIGN KEY (recorded_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT fk_tb_fee_refunds_voided_by   FOREIGN KEY (voided_by)   REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_fee_refunds_amount CHECK (amount > 0),
    CONSTRAINT chk_tb_fee_refunds_reason CHECK (btrim(reason) <> ''),
    CONSTRAINT chk_tb_fee_refunds_mode   CHECK (payment_mode IN ('Cash', 'Cheque', 'UPI', 'Card', 'Bank Transfer', 'Online')),
    CONSTRAINT chk_tb_fee_refunds_status CHECK (status IN ('Active', 'Voided')),
    CONSTRAINT chk_tb_fee_refunds_void CHECK (
        status <> 'Voided' OR (voided_by IS NOT NULL AND voided_at IS NOT NULL AND void_reason IS NOT NULL AND btrim(void_reason) <> ''))
);
CREATE INDEX IF NOT EXISTS idx_tb_fee_refunds_date    ON public.tb_fee_refunds (school_id, refund_date);
CREATE INDEX IF NOT EXISTS idx_tb_fee_refunds_payment ON public.tb_fee_refunds (payment_id);
CREATE INDEX IF NOT EXISTS idx_tb_fee_refunds_student ON public.tb_fee_refunds (school_id, student_id);

ALTER TABLE public.tb_salary_payments ADD COLUMN IF NOT EXISTS employee_name_snapshot varchar(300) NULL;
ALTER TABLE public.tb_salary_payments ADD COLUMN IF NOT EXISTS designation_snapshot   varchar(100) NULL;

DO $fin6b$
DECLARE
    v_filled bigint;
BEGIN
    IF NOT (SELECT migrating FROM _fin6_state) THEN RETURN; END IF;

    -- rows paid before this script: the employee's CURRENT name and designation, only where there is none yet
    WITH filled AS (
        UPDATE public.tb_salary_payments p
           SET employee_name_snapshot = COALESCE(p.employee_name_snapshot, NULLIF(concat_ws(' ', NULLIF(btrim(e.first_name), ''), NULLIF(btrim(e.middle_name), ''), NULLIF(btrim(e.last_name), '')), '')),
               designation_snapshot   = COALESCE(p.designation_snapshot, d.designation_name)
          FROM public.tb_employees e
          LEFT JOIN public.tb_employee_designations d ON d.designation_id = e.designation_id
         WHERE e.school_id = p.school_id AND e.employee_id = p.employee_id
           AND (p.employee_name_snapshot IS NULL OR p.designation_snapshot IS NULL)
        RETURNING p.salary_payment_id)
    SELECT count(*) INTO v_filled FROM filled;
    RAISE NOTICE 'BACKFILL: % salary payment(s) given the employee''s current name and designation (they had no snapshot).', v_filled;
END
$fin6b$;

DO $fin6v$
DECLARE
    b record;
    v_rows bigint;
    v_print text;
BEGIN
    IF NOT (SELECT migrating FROM _fin6_state) THEN RETURN; END IF;
    IF to_regclass('public.tb_fee_refunds') IS NULL OR (SELECT count(*) FROM public.tb_fee_refunds) <> 0 THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: the refund table is missing or not empty. Everything is rolled back.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.tb_salary_payments WHERE employee_name_snapshot IS NULL OR designation_snapshot IS NULL) THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: a salary payment is still without a snapshot. Everything is rolled back.';
    END IF;
    FOR b IN SELECT * FROM _fin6_before ORDER BY what LOOP
        IF b.what = 'tb_fee_payments' THEN
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print FROM public.tb_fee_payments t;
        ELSIF b.what = 'tb_fee_payment_allocations' THEN
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print FROM public.tb_fee_payment_allocations t;
        ELSIF b.what = 'tb_student_fee_dues' THEN
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print FROM public.tb_student_fee_dues t;
        ELSE
            SELECT count(*), coalesce(md5(string_agg((to_jsonb(t) - 'employee_name_snapshot' - 'designation_snapshot')::text, E'\n' ORDER BY (to_jsonb(t) - 'employee_name_snapshot' - 'designation_snapshot')::text)), '')
              INTO v_rows, v_print FROM public.tb_salary_payments t;
        END IF;
        IF v_rows <> b.rows OR v_print <> b.fingerprint THEN
            RAISE EXCEPTION 'VERIFICATION FAILED: % changed (before % rows %, after % rows %). Everything is rolled back.', b.what, b.rows, b.fingerprint, v_rows, v_print;
        END IF;
        RAISE NOTICE 'FINGERPRINT %: % rows, % (unchanged)', b.what, v_rows, v_print;
    END LOOP;
    RAISE NOTICE 'VERIFIED: tb_fee_refunds exists and is empty; no fee payment, allocation or due was changed; every salary payment has a snapshot.';
END
$fin6v$;

COMMIT;

SELECT (SELECT count(*) FROM public.tb_fee_refunds) AS refunds, (SELECT count(*) FROM public.tb_salary_payments) AS salary_payments,
       (SELECT count(*) FROM public.tb_salary_payments WHERE employee_name_snapshot IS NOT NULL) AS salary_payments_with_snapshot;
