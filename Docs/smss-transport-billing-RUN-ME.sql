-- =====================================================================================================================
-- RUN-ME: TRANSPORT FEE BILLING, stage T1  (one self-contained file for pgAdmin's Query Tool; single transaction)
-- Design: Docs/transport-fee-billing-design.md and the owner's decisions of 9 Dec 2026. Deploy-order number 37. Needs scripts 35 and 36 (and the base
-- fee, student-transport and academic-year tables) first.
--
-- WHAT IT DOES
--   1. tb_fee_types.system_key (nullable) + a partial unique index (school_id, system_key): a fee type the application owns. Each school gets ONE
--      protected 'TRANSPORT' fee type: an existing type is ADOPTED when the school has exactly one candidate (code TRANSPORT, or the name "Transport"),
--      otherwise "Transport Fee" (code TRANSPORT) is created. A school with two or more candidates is listed as a WARNING and left alone (nothing guessed).
--      An adopted type keeps its is_optional flag, name and code; only system_key is set.
--   2. tb_student_fee_items.source ('STRUCTURE' default | 'TRANSPORT'): where the item comes from. Every existing item stays 'STRUCTURE'.
--   3. tb_student_transport gets start_date, end_date, fee_amount (the per-cycle fee LOCKED on the assignment), the per-student amount override with its
--      reason / who / when, and changed_by. Existing rows: start_date = the academic year's start date, fee_amount = the area's CURRENT fee, end_date = the
--      date an Inactive row was last updated.
--   4. New tables: tb_transport_billing_settings (one row per school, optional: no row = Monthly, due day 10), tb_student_transport_history (every assign,
--      change of area, stop and override, append-only) and tb_transport_area_fee_changes (audit of an area fee change, used by a later stage).
--   5. A READ-ONLY DRY-RUN REPORT (printed as NOTICEs, nothing is changed by it): structure lines that already use a Transport-like fee type, students who
--      already have an item of it, assignments in closed years / on inactive areas / with a zero fee, and the schools left alone.
--   THIS SCRIPT CREATES NO FEE ITEM AND NO DUE. It prints a fingerprint of the fee tables before and after and refuses (rolls back) if any differs.
--   Billing for assignments that already exist starts only when a School Admin runs the previewed action of a later stage.
--
-- BEFORE YOU RUN IT
--   1. TAKE A pg_dump BACKUP FIRST, e.g.:  pg_dump -h localhost -U postgres -Fc -f smss-db-before-transport-billing.dump smss-db
--   2. Make sure you are connected to the RIGHT database: the script prints current_database() first.
--   DEPLOY ORDER: before the API build that contains transport billing (that build reads the new columns and tables).
--
-- RE-RUNNING IT: safe; a second run changes nothing and prints "ALREADY MIGRATED: nothing changed".
-- HOW TO ROLL BACK (only while no assignment has been billed): DROP TABLE public.tb_transport_area_fee_changes, public.tb_student_transport_history,
--      public.tb_transport_billing_settings;  ALTER TABLE public.tb_student_transport DROP COLUMN start_date, DROP COLUMN end_date, DROP COLUMN fee_amount,
--      DROP COLUMN override_amount, DROP COLUMN override_reason, DROP COLUMN override_by, DROP COLUMN override_at, DROP COLUMN changed_by;
--      ALTER TABLE public.tb_student_fee_items DROP COLUMN source;  DROP INDEX uq_tb_fee_types_school_system_key;  ALTER TABLE public.tb_fee_types DROP COLUMN system_key;
--      (and delete the fee types this script created: the ones whose created_at is the run time and that have no structure line or item).
-- =====================================================================================================================

BEGIN;

CREATE TEMP TABLE _tb37_state  (migrating boolean NOT NULL) ON COMMIT DROP;
CREATE TEMP TABLE _tb37_before (what text PRIMARY KEY, rows bigint, fingerprint text) ON COMMIT DROP;
CREATE TEMP TABLE _tb37_types  (fee_type_id bigint PRIMARY KEY) ON COMMIT DROP;   -- the fee types that existed before this run
CREATE TEMP TABLE _tb37_skipped (school_id text PRIMARY KEY) ON COMMIT DROP;      -- schools with several candidates: left alone

DO $tb37$
DECLARE
    v_mig boolean;
    r record;
BEGIN
    RAISE NOTICE 'Connected to database: %   (server port %, user %)', current_database(), inet_server_port(), current_user;
    RAISE NOTICE 'If this is not the database you meant to change, run ROLLBACK now.';
    IF to_regclass('public.tb_schools') IS NULL OR to_regclass('public.tb_fee_types') IS NULL OR to_regclass('public.tb_student_fee_items') IS NULL
       OR to_regclass('public.tb_student_fee_dues') IS NULL OR to_regclass('public.tb_student_transport') IS NULL OR to_regclass('public.tb_transport_areas') IS NULL
       OR to_regclass('public.tb_academic_years') IS NULL OR to_regclass('public.lut_fee_frequency') IS NULL OR to_regclass('public.tb_users') IS NULL THEN
        RAISE EXCEPTION 'A table this needs is missing (the fee, student-transport and academic-year scripts must be run first). Nothing was changed.';
    END IF;
    IF to_regclass('public.tb_fee_refunds') IS NULL THEN
        RAISE EXCEPTION 'tb_fee_refunds is missing: run script 36 (smss-fin-s6-refunds-RUN-ME.sql) first. Nothing was changed.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.lut_fee_frequency WHERE frequency_code = 'MONTHLY') THEN
        RAISE EXCEPTION 'lut_fee_frequency has no MONTHLY row. Nothing was changed.';
    END IF;

    v_mig := NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_student_transport' AND column_name = 'start_date')
          OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_fee_types' AND column_name = 'system_key')
          OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_student_fee_items' AND column_name = 'source')
          OR to_regclass('public.tb_transport_billing_settings') IS NULL OR to_regclass('public.tb_student_transport_history') IS NULL
          OR to_regclass('public.tb_transport_area_fee_changes') IS NULL;
    INSERT INTO _tb37_state VALUES (v_mig);
    IF NOT v_mig THEN RAISE NOTICE 'ALREADY MIGRATED: nothing changed'; RETURN; END IF;

    -- ------------------------------------------------------------------ the dry-run report (read only)
    RAISE NOTICE '---- DRY-RUN REPORT (nothing below is changed by this script) ----';
    FOR r IN
        SELECT s.school_id, t.fee_type_id, t.fee_type_code, t.fee_type_name, t.is_optional,
               (SELECT count(*) FROM public.tb_fee_structure_details d WHERE d.fee_type_id = t.fee_type_id) AS lines,
               (SELECT count(*) FROM public.tb_student_fee_items i WHERE i.fee_type_id = t.fee_type_id) AS items,
               (SELECT count(*) FROM public.tb_student_fee_dues du JOIN public.tb_student_fee_items i ON i.student_fee_item_id = du.student_fee_item_id WHERE i.fee_type_id = t.fee_type_id) AS dues,
               (SELECT count(*) FROM public.tb_student_fee_dues du JOIN public.tb_student_fee_items i ON i.student_fee_item_id = du.student_fee_item_id WHERE i.fee_type_id = t.fee_type_id AND du.amount_paid > 0) AS paid_dues
          FROM public.tb_fee_types t JOIN public.tb_schools s ON s.school_id = t.school_id
         WHERE upper(t.fee_type_code) = 'TRANSPORT' OR lower(btrim(t.fee_type_name)) = 'transport'
         ORDER BY s.school_id, t.fee_type_id
    LOOP
        RAISE NOTICE 'CANDIDATE: school % fee type #% "%" (code %, optional %): % structure line(s), % student item(s), % due(s), % with a payment.',
            r.school_id, r.fee_type_id, r.fee_type_name, r.fee_type_code, r.is_optional, r.lines, r.items, r.dues, r.paid_dues;
    END LOOP;
    FOR r IN
        SELECT t.school_id, count(*) FILTER (WHERE st.sname = 'Active') AS active_rows, count(*) FILTER (WHERE y.closed_at IS NOT NULL AND st.sname = 'Active') AS closed_year,
               count(*) FILTER (WHERE a.status_id <> (SELECT sid FROM public.lut_status WHERE sname = 'Active' AND stype = 'general status') AND st.sname = 'Active') AS inactive_area,
               count(*) FILTER (WHERE a.transport_fee = 0 AND st.sname = 'Active') AS zero_fee,
               coalesce(sum(a.transport_fee) FILTER (WHERE st.sname = 'Active' AND y.closed_at IS NULL), 0) AS per_cycle_total
          FROM public.tb_student_transport t
          JOIN public.lut_status st ON st.sid = t.status_id
          JOIN public.tb_transport_areas a ON a.school_id = t.school_id AND a.area_id = t.area_id
          JOIN public.tb_academic_years y ON y.academic_year_id = t.academic_year_id
         GROUP BY t.school_id ORDER BY t.school_id
    LOOP
        RAISE NOTICE 'ASSIGNMENTS: school %: % Active (% in a closed year, % on an inactive area, % with a zero fee); % per billing cycle in total for the open ones. NOTHING is billed by this script.',
            r.school_id, r.active_rows, r.closed_year, r.inactive_area, r.zero_fee, r.per_cycle_total;
    END LOOP;

    -- ------------------------------------------------------------------ fingerprints of what must not change
    INSERT INTO _tb37_before SELECT 'tb_student_fee_items', count(*), coalesce(md5(string_agg((to_jsonb(t))::text, E'\n' ORDER BY (to_jsonb(t))::text)), '') FROM public.tb_student_fee_items t;
    INSERT INTO _tb37_before SELECT 'tb_student_fee_dues', count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_student_fee_dues t;
    INSERT INTO _tb37_before SELECT 'tb_fee_payments', count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_fee_payments t;
    INSERT INTO _tb37_before SELECT 'tb_fee_payment_allocations', count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_fee_payment_allocations t;
    INSERT INTO _tb37_before SELECT 'tb_fee_refunds', count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_fee_refunds t;
    INSERT INTO _tb37_before SELECT 'tb_fee_structure_details', count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_fee_structure_details t;
    INSERT INTO _tb37_before SELECT 'tb_transport_areas', count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_transport_areas t;
    INSERT INTO _tb37_before SELECT 'tb_fee_types', count(*), coalesce(md5(string_agg((to_jsonb(t))::text, E'\n' ORDER BY (to_jsonb(t))::text)), '') FROM public.tb_fee_types t;
    INSERT INTO _tb37_before SELECT 'tb_student_transport', count(*),
        coalesce(md5(string_agg(concat_ws('|', t.student_transport_id, t.school_id, t.student_id, t.academic_year_id, t.area_id, t.status_id), E'\n' ORDER BY t.student_transport_id)), '') FROM public.tb_student_transport t;
    INSERT INTO _tb37_types SELECT fee_type_id FROM public.tb_fee_types;
    RAISE NOTICE 'BEFORE: % fee items, % dues, % payments, % assignments.',
        (SELECT rows FROM _tb37_before WHERE what = 'tb_student_fee_items'), (SELECT rows FROM _tb37_before WHERE what = 'tb_student_fee_dues'),
        (SELECT rows FROM _tb37_before WHERE what = 'tb_fee_payments'), (SELECT rows FROM _tb37_before WHERE what = 'tb_student_transport');
END
$tb37$;

-- ---------------------------------------------------------------------------------------------------- 1. the protected fee type
ALTER TABLE public.tb_fee_types ADD COLUMN IF NOT EXISTS system_key varchar(20) NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tb_fee_types_school_system_key ON public.tb_fee_types (school_id, system_key) WHERE system_key IS NOT NULL;

-- ---------------------------------------------------------------------------------------------------- 2. where an item comes from
ALTER TABLE public.tb_student_fee_items ADD COLUMN IF NOT EXISTS source varchar(12) NOT NULL DEFAULT 'STRUCTURE';
DO $tb37c$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_student_fee_items_source') THEN
        ALTER TABLE public.tb_student_fee_items ADD CONSTRAINT chk_tb_student_fee_items_source CHECK (source IN ('STRUCTURE', 'TRANSPORT'));
    END IF;
END
$tb37c$;

-- ---------------------------------------------------------------------------------------------------- 3. the assignment
ALTER TABLE public.tb_student_transport ADD COLUMN IF NOT EXISTS start_date      date          NULL;
ALTER TABLE public.tb_student_transport ADD COLUMN IF NOT EXISTS end_date        date          NULL;
ALTER TABLE public.tb_student_transport ADD COLUMN IF NOT EXISTS fee_amount      numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.tb_student_transport ADD COLUMN IF NOT EXISTS override_amount numeric(12,2) NULL;
ALTER TABLE public.tb_student_transport ADD COLUMN IF NOT EXISTS override_reason varchar(500)  NULL;
ALTER TABLE public.tb_student_transport ADD COLUMN IF NOT EXISTS override_by     bigint        NULL;
ALTER TABLE public.tb_student_transport ADD COLUMN IF NOT EXISTS override_at     timestamptz   NULL;
ALTER TABLE public.tb_student_transport ADD COLUMN IF NOT EXISTS changed_by      bigint        NULL;
DO $tb37d$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tb_student_transport_override_by') THEN
        ALTER TABLE public.tb_student_transport ADD CONSTRAINT fk_tb_student_transport_override_by FOREIGN KEY (override_by) REFERENCES public.tb_users (user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tb_student_transport_changed_by') THEN
        ALTER TABLE public.tb_student_transport ADD CONSTRAINT fk_tb_student_transport_changed_by FOREIGN KEY (changed_by) REFERENCES public.tb_users (user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_student_transport_fee') THEN
        ALTER TABLE public.tb_student_transport ADD CONSTRAINT chk_tb_student_transport_fee CHECK (fee_amount >= 0 AND (override_amount IS NULL OR override_amount >= 0));
    END IF;
    -- an override always carries its reason, who set it and when (a School Admin decision, audited)
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_student_transport_override') THEN
        ALTER TABLE public.tb_student_transport ADD CONSTRAINT chk_tb_student_transport_override CHECK (
            override_amount IS NULL OR (override_reason IS NOT NULL AND char_length(btrim(override_reason)) >= 10 AND override_by IS NOT NULL AND override_at IS NOT NULL));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_student_transport_dates') THEN
        ALTER TABLE public.tb_student_transport ADD CONSTRAINT chk_tb_student_transport_dates CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date);
    END IF;
END
$tb37d$;

-- ---------------------------------------------------------------------------------------------------- 4. new tables
CREATE TABLE IF NOT EXISTS public.tb_transport_billing_settings (
    school_id         varchar(100) NOT NULL,
    frequency_id      bigint       NOT NULL,
    due_day           smallint     NOT NULL DEFAULT 10,
    installment_plan  varchar(12)  NOT NULL DEFAULT 'NONE',
    updated_by        bigint       NULL,
    created_at        timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_transport_billing_settings_pkey PRIMARY KEY (school_id),
    CONSTRAINT fk_tb_transport_billing_settings_school    FOREIGN KEY (school_id)    REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_transport_billing_settings_frequency FOREIGN KEY (frequency_id) REFERENCES public.lut_fee_frequency (frequency_id),
    CONSTRAINT fk_tb_transport_billing_settings_user      FOREIGN KEY (updated_by)   REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_transport_billing_settings_day  CHECK (due_day BETWEEN 1 AND 31),
    CONSTRAINT chk_tb_transport_billing_settings_plan CHECK (installment_plan IN ('NONE', 'QUARTERLY', 'MONTHLY'))
);

CREATE TABLE IF NOT EXISTS public.tb_student_transport_history (
    history_id            bigint        GENERATED ALWAYS AS IDENTITY,
    school_id             varchar(100)  NOT NULL,
    student_transport_id  bigint        NOT NULL,
    student_id            varchar(20)   NOT NULL,
    academic_year_id      bigint        NOT NULL,
    event_type            varchar(20)   NOT NULL,
    area_id               bigint        NULL,
    previous_area_id      bigint        NULL,
    fee_amount            numeric(12,2) NULL,
    previous_fee_amount   numeric(12,2) NULL,
    override_amount       numeric(12,2) NULL,
    effective_date        date          NOT NULL,
    reason                varchar(500)  NULL,
    created_by            bigint        NOT NULL,
    created_at            timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_student_transport_history_pkey PRIMARY KEY (history_id),
    CONSTRAINT fk_tb_student_transport_history_school     FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_student_transport_history_assignment FOREIGN KEY (student_transport_id) REFERENCES public.tb_student_transport (student_transport_id),
    CONSTRAINT fk_tb_student_transport_history_area       FOREIGN KEY (school_id, area_id) REFERENCES public.tb_transport_areas (school_id, area_id),
    CONSTRAINT fk_tb_student_transport_history_user       FOREIGN KEY (created_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_student_transport_history_event CHECK (event_type IN ('ASSIGN', 'REACTIVATE', 'CHANGE_AREA', 'STOP', 'OVERRIDE_SET', 'OVERRIDE_CLEAR', 'REPRICED', 'BILLED'))
);
CREATE INDEX IF NOT EXISTS idx_tb_student_transport_history_student ON public.tb_student_transport_history (school_id, student_id, academic_year_id);

-- A database that ran the first (T1) copy of this script has the history table with the shorter event list: widen it (this one step also runs when ALREADY MIGRATED).
DO $tb37e$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.tb_student_transport_history'::regclass AND conname = 'chk_tb_student_transport_history_event'
               AND pg_get_constraintdef(oid) NOT LIKE '%BILLED%') THEN
        ALTER TABLE public.tb_student_transport_history DROP CONSTRAINT chk_tb_student_transport_history_event;
        ALTER TABLE public.tb_student_transport_history ADD CONSTRAINT chk_tb_student_transport_history_event
            CHECK (event_type IN ('ASSIGN', 'REACTIVATE', 'CHANGE_AREA', 'STOP', 'OVERRIDE_SET', 'OVERRIDE_CLEAR', 'REPRICED', 'BILLED'));
        RAISE NOTICE 'UPGRADED: the transport history now also allows the events REPRICED and BILLED';
    END IF;
END
$tb37e$;

CREATE TABLE IF NOT EXISTS public.tb_transport_area_fee_changes (
    change_id          bigint        GENERATED ALWAYS AS IDENTITY,
    school_id          varchar(100)  NOT NULL,
    area_id            bigint        NOT NULL,
    old_fee            numeric(12,2) NOT NULL,
    new_fee            numeric(12,2) NOT NULL,
    mode               varchar(30)   NOT NULL,
    students_affected  integer       NOT NULL DEFAULT 0,
    dues_affected      integer       NOT NULL DEFAULT 0,
    created_by         bigint        NOT NULL,
    created_at         timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT tb_transport_area_fee_changes_pkey PRIMARY KEY (change_id),
    CONSTRAINT fk_tb_transport_area_fee_changes_area FOREIGN KEY (school_id, area_id) REFERENCES public.tb_transport_areas (school_id, area_id),
    CONSTRAINT fk_tb_transport_area_fee_changes_user FOREIGN KEY (created_by) REFERENCES public.tb_users (user_id),
    CONSTRAINT chk_tb_transport_area_fee_changes_mode CHECK (mode IN ('NEW_ONLY', 'APPLY_TO_UNPAID_FUTURE'))
);
CREATE INDEX IF NOT EXISTS idx_tb_transport_area_fee_changes_area ON public.tb_transport_area_fee_changes (school_id, area_id);

-- ---------------------------------------------------------------------------------------------------- data: backfill + the fee type per school
DO $tb37b$
DECLARE
    s record;
    v_adopt bigint;
    v_cands int;
    v_created int := 0;
    v_adopted int := 0;
    v_rows int;
BEGIN
    IF NOT (SELECT migrating FROM _tb37_state) THEN RETURN; END IF;

    -- existing assignments: start of the year, the area's CURRENT fee locked on the row, an ended row gets the day it was last changed
    UPDATE public.tb_student_transport t
       SET start_date = y.start_date,
           fee_amount = a.transport_fee,
           end_date   = CASE WHEN st.sname = 'Active' THEN NULL ELSE GREATEST(y.start_date, t.updated_at::date) END
      FROM public.tb_academic_years y, public.tb_transport_areas a, public.lut_status st
     WHERE y.academic_year_id = t.academic_year_id AND a.school_id = t.school_id AND a.area_id = t.area_id AND st.sid = t.status_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RAISE NOTICE 'BACKFILL: % assignment(s) given a start date and their area''s current fee (locked).', v_rows;
    IF EXISTS (SELECT 1 FROM public.tb_student_transport WHERE start_date IS NULL) THEN
        RAISE EXCEPTION 'An assignment could not be given a start date. Everything is rolled back.';
    END IF;
    ALTER TABLE public.tb_student_transport ALTER COLUMN start_date SET NOT NULL;

    -- the protected Transport fee type of every school that has an academic year (a school that has none yet gets it when its first student is assigned)
    FOR s IN SELECT sc.school_id FROM public.tb_schools sc WHERE EXISTS (SELECT 1 FROM public.tb_academic_years y WHERE y.school_id = sc.school_id) ORDER BY sc.school_id LOOP
        IF EXISTS (SELECT 1 FROM public.tb_fee_types WHERE school_id = s.school_id AND system_key = 'TRANSPORT') THEN CONTINUE; END IF;
        SELECT count(*), min(fee_type_id) INTO v_cands, v_adopt FROM public.tb_fee_types
         WHERE school_id = s.school_id AND (upper(fee_type_code) = 'TRANSPORT' OR lower(btrim(fee_type_name)) = 'transport');
        IF v_cands = 1 THEN
            UPDATE public.tb_fee_types SET system_key = 'TRANSPORT' WHERE fee_type_id = v_adopt;
            v_adopted := v_adopted + 1;
        ELSIF v_cands = 0 THEN
            INSERT INTO public.tb_fee_types (school_id, fee_type_name, fee_type_code, description, is_optional, isactive, system_key)
            VALUES (s.school_id, 'Transport Fee', 'TRANSPORT', 'School bus fee, charged to each student assigned to a transport area. Managed by the system.', true, true, 'TRANSPORT');
            v_created := v_created + 1;
        ELSE
            INSERT INTO _tb37_skipped VALUES (s.school_id);
            RAISE WARNING 'SKIPPED school %: % fee types look like Transport; nothing was changed for it. Rename or deactivate the extra ones; the first assignment in that school adopts the one with code TRANSPORT.', s.school_id, v_cands;
        END IF;
    END LOOP;
    RAISE NOTICE 'FEE TYPES: % existing type(s) adopted, % created, % school(s) left alone.', v_adopted, v_created, (SELECT count(*) FROM _tb37_skipped);
END
$tb37b$;

-- ---------------------------------------------------------------------------------------------------- verification
DO $tb37v$
DECLARE
    b record;
    v_rows bigint;
    v_print text;
BEGIN
    IF NOT (SELECT migrating FROM _tb37_state) THEN RETURN; END IF;
    FOR b IN SELECT * FROM _tb37_before ORDER BY what LOOP
        IF b.what = 'tb_student_fee_items' THEN
            SELECT count(*), coalesce(md5(string_agg((to_jsonb(t) - 'source')::text, E'\n' ORDER BY (to_jsonb(t) - 'source')::text)), '') INTO v_rows, v_print FROM public.tb_student_fee_items t;
        ELSIF b.what = 'tb_student_fee_dues' THEN
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print FROM public.tb_student_fee_dues t;
        ELSIF b.what = 'tb_fee_payments' THEN
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print FROM public.tb_fee_payments t;
        ELSIF b.what = 'tb_fee_payment_allocations' THEN
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print FROM public.tb_fee_payment_allocations t;
        ELSIF b.what = 'tb_fee_refunds' THEN
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print FROM public.tb_fee_refunds t;
        ELSIF b.what = 'tb_fee_structure_details' THEN
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print FROM public.tb_fee_structure_details t;
        ELSIF b.what = 'tb_transport_areas' THEN
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print FROM public.tb_transport_areas t;
        ELSIF b.what = 'tb_fee_types' THEN   -- the types that existed before: every column but system_key is as it was
            SELECT count(*), coalesce(md5(string_agg((to_jsonb(t) - 'system_key')::text, E'\n' ORDER BY (to_jsonb(t) - 'system_key')::text)), '') INTO v_rows, v_print
              FROM public.tb_fee_types t WHERE t.fee_type_id IN (SELECT fee_type_id FROM _tb37_types);
        ELSE
            SELECT count(*), coalesce(md5(string_agg(concat_ws('|', t.student_transport_id, t.school_id, t.student_id, t.academic_year_id, t.area_id, t.status_id), E'\n' ORDER BY t.student_transport_id)), '') INTO v_rows, v_print FROM public.tb_student_transport t;
        END IF;
        IF v_rows <> b.rows OR v_print <> b.fingerprint THEN
            RAISE EXCEPTION 'VERIFICATION FAILED: % changed (before % rows %, after % rows %). Everything is rolled back.', b.what, b.rows, b.fingerprint, v_rows, v_print;
        END IF;
        RAISE NOTICE 'FINGERPRINT %: % rows, % (unchanged)', b.what, v_rows, v_print;
    END LOOP;
    -- fee types: the old rows are untouched except for system_key, and only the expected number were added
    IF (SELECT count(*) FROM public.tb_fee_types WHERE fee_type_id IN (SELECT fee_type_id FROM _tb37_types)) <> (SELECT rows FROM _tb37_before WHERE what = 'tb_fee_types') THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: a fee type that existed before disappeared. Everything is rolled back.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.tb_student_fee_items WHERE source <> 'STRUCTURE') THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: a fee item is not from the structure. Everything is rolled back.';
    END IF;
    IF (SELECT count(*) FROM public.tb_student_fee_items) <> (SELECT rows FROM _tb37_before WHERE what = 'tb_student_fee_items')
       OR (SELECT count(*) FROM public.tb_student_fee_dues) <> (SELECT rows FROM _tb37_before WHERE what = 'tb_student_fee_dues') THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: this script must create no fee item and no due. Everything is rolled back.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.tb_schools sc WHERE EXISTS (SELECT 1 FROM public.tb_academic_years y WHERE y.school_id = sc.school_id)
                  AND NOT EXISTS (SELECT 1 FROM public.tb_fee_types t WHERE t.school_id = sc.school_id AND t.system_key = 'TRANSPORT')
                  AND sc.school_id NOT IN (SELECT school_id FROM _tb37_skipped)) THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: a school has no Transport fee type. Everything is rolled back.';
    END IF;
    RAISE NOTICE 'VERIFIED: every school has its protected Transport fee type (except the ones listed as skipped); no fee item, due, payment, allocation, refund, structure line or area was changed.';
END
$tb37v$;

COMMIT;

SELECT (SELECT count(*) FROM public.tb_fee_types WHERE system_key = 'TRANSPORT') AS transport_fee_types,
       (SELECT count(*) FROM public.tb_student_transport) AS assignments,
       (SELECT count(*) FROM public.tb_student_fee_items WHERE source = 'TRANSPORT') AS transport_items;
