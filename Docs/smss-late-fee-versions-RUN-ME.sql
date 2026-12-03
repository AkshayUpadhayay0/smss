-- =====================================================================================================================
-- RUN-ME: late fee rule VERSIONS  (one self-contained file for pgAdmin's Query Tool; single transaction)
-- Design: Docs/late-fee-rule-versions-design.md (approved 3 Dec 2026).
--
-- WHY: one rule per school was applied as it stood on the PAYMENT day, so changing it changed what old unpaid installments were charged. Now each installment uses the version in force on its DUE date.
-- WHAT IT DOES
--   1. tb_school_late_fee_rule_versions        one row per saved rule, with effective_from (installments due on or after it)
--   2. tb_school_late_fee_rule_version_types   the fee types that attract a late fee under that version
--   3. tb_school_late_fee_rule_version_audit   who deleted a (still future) version, and what it said
--   4. tb_fee_payment_late_fees.rule_version_id  which version a late fee row was charged under (NULL on rows charged before this)
--   5. every existing rule becomes version 1, effective from the beginning (1900-01-01), with the fee types ticked now: NOTHING CHANGES for existing data
--   tb_school_late_fee_rules and tb_fee_types.applies_late_fee are left as they are (unused by the new build, so a roll back is possible).
--   Verification (raises and rolls everything back): payments, late fee rows, dues, rules and fee types are unchanged; one version per rule with the same figures and the same fee types.
--
-- BEFORE YOU RUN IT
--   1. TAKE A pg_dump BACKUP FIRST, e.g.:  pg_dump -h localhost -U postgres -Fc -f smss-db-before-late-fee-versions.dump smss-db
--   2. Make sure you are connected to the RIGHT database: the script prints current_database() first.
--   DEPLOY ORDER: run this BEFORE the API build that reads the versions. A rule saved on the OLD build after this script has run is not carried over, so deploy the API right after.
--
-- RE-RUNNING IT: safe; a second run changes nothing and prints "ALREADY MIGRATED: nothing changed".
--
-- ROLL BACK (loses versions saved since; the old build then uses the old single rule again)
--   ALTER TABLE public.tb_fee_payment_late_fees DROP COLUMN rule_version_id;
--   DROP TABLE public.tb_school_late_fee_rule_version_audit, public.tb_school_late_fee_rule_version_types, public.tb_school_late_fee_rule_versions;
-- =====================================================================================================================

BEGIN;

DO $lfv$
DECLARE
    b_pay text; b_late text; b_due bigint; b_rule text; b_type text;
    a_pay text; a_late text; a_due bigint; a_rule text; a_type text;
    v_rules bigint; v_bad bigint;
BEGIN
    RAISE NOTICE 'Connected to database: %   (server port %, user %)', current_database(), inet_server_port(), current_user;
    IF to_regclass('public.tb_school_late_fee_rules') IS NULL OR to_regclass('public.tb_fee_payment_late_fees') IS NULL THEN
        RAISE EXCEPTION 'The late fee tables do not exist: run the earlier scripts of Docs/deploy-order.md first. Nothing was changed.';
    END IF;
    IF to_regclass('public.tb_school_late_fee_rule_versions') IS NOT NULL THEN
        RAISE NOTICE 'ALREADY MIGRATED: nothing changed';
        RETURN;
    END IF;

    SELECT coalesce(md5(string_agg(to_jsonb(p)::text, E'\n' ORDER BY payment_id)), '') INTO b_pay FROM public.tb_fee_payments p;
    SELECT coalesce(md5(string_agg(to_jsonb(l)::text, E'\n' ORDER BY late_fee_id)), '') INTO b_late FROM public.tb_fee_payment_late_fees l;
    SELECT count(*) INTO b_due FROM public.tb_student_fee_dues;
    SELECT coalesce(md5(string_agg(to_jsonb(r)::text, E'\n' ORDER BY school_id)), '') INTO b_rule FROM public.tb_school_late_fee_rules r;
    SELECT coalesce(md5(string_agg(to_jsonb(t)::text, E'\n' ORDER BY fee_type_id)), '') INTO b_type FROM public.tb_fee_types t;

    CREATE TABLE public.tb_school_late_fee_rule_versions (
        version_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        school_id      varchar(100)  NOT NULL,
        effective_from date          NOT NULL,               -- 1900-01-01 = from the beginning (the rule that existed before versions)
        is_enabled     boolean       NOT NULL,
        rule_type      varchar(10)   NULL,
        amount         numeric(12,2) NULL,
        percent        numeric(5,2)  NULL,
        grace_days     integer       NOT NULL DEFAULT 0,
        cap_per_due    numeric(12,2) NULL,
        tax_applies    boolean       NOT NULL DEFAULT false,
        created_at     timestamptz   NOT NULL DEFAULT CURRENT_TIMESTAMP,
        created_by     bigint        NULL,
        CONSTRAINT uq_tb_late_fee_rule_versions_school UNIQUE (school_id, version_id),
        CONSTRAINT fk_tb_late_fee_rule_versions_school FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
        CONSTRAINT fk_tb_late_fee_rule_versions_user   FOREIGN KEY (created_by) REFERENCES public.tb_users (user_id),
        CONSTRAINT chk_tb_late_fee_rule_versions_type  CHECK (rule_type IS NULL OR rule_type IN ('FLAT', 'PER_DAY', 'PERCENT')),
        CONSTRAINT chk_tb_late_fee_rule_versions_grace CHECK (grace_days BETWEEN 0 AND 365),
        CONSTRAINT chk_tb_late_fee_rule_versions_cap   CHECK (cap_per_due IS NULL OR cap_per_due > 0),
        CONSTRAINT chk_tb_late_fee_rule_versions_value CHECK (
            NOT is_enabled OR (rule_type IN ('FLAT', 'PER_DAY') AND amount IS NOT NULL AND amount > 0) OR (rule_type = 'PERCENT' AND percent IS NOT NULL AND percent > 0 AND percent <= 100))
    );
    CREATE INDEX idx_tb_late_fee_rule_versions_pick ON public.tb_school_late_fee_rule_versions (school_id, effective_from, version_id);

    CREATE TABLE public.tb_school_late_fee_rule_version_types (
        version_id  bigint       NOT NULL,
        school_id   varchar(100) NOT NULL,
        fee_type_id bigint       NOT NULL,
        CONSTRAINT pk_tb_late_fee_rule_version_types PRIMARY KEY (version_id, fee_type_id),
        CONSTRAINT fk_tb_late_fee_rule_version_types_version FOREIGN KEY (school_id, version_id) REFERENCES public.tb_school_late_fee_rule_versions (school_id, version_id) ON DELETE CASCADE,
        CONSTRAINT fk_tb_late_fee_rule_version_types_type    FOREIGN KEY (fee_type_id) REFERENCES public.tb_fee_types (fee_type_id)
    );

    CREATE TABLE public.tb_school_late_fee_rule_version_audit (
        audit_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        school_id  varchar(100) NOT NULL,
        version_id bigint       NOT NULL,                     -- no foreign key: the version is gone
        action     varchar(20)  NOT NULL,
        details    jsonb        NOT NULL,
        done_by    bigint       NOT NULL,
        done_at    timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT fk_tb_late_fee_rule_version_audit_school FOREIGN KEY (school_id) REFERENCES public.tb_schools (school_id),
        CONSTRAINT fk_tb_late_fee_rule_version_audit_user   FOREIGN KEY (done_by) REFERENCES public.tb_users (user_id),
        CONSTRAINT chk_tb_late_fee_rule_version_audit_action CHECK (action IN ('DELETED'))
    );

    ALTER TABLE public.tb_fee_payment_late_fees ADD COLUMN rule_version_id bigint NULL;
    ALTER TABLE public.tb_fee_payment_late_fees ADD CONSTRAINT fk_tb_fee_payment_late_fees_version
        FOREIGN KEY (school_id, rule_version_id) REFERENCES public.tb_school_late_fee_rule_versions (school_id, version_id);

    INSERT INTO public.tb_school_late_fee_rule_versions (school_id, effective_from, is_enabled, rule_type, amount, percent, grace_days, cap_per_due, tax_applies, created_at, created_by)
    SELECT school_id, DATE '1900-01-01', is_enabled, rule_type, amount, percent, grace_days, cap_per_due, tax_applies, updated_at, updated_by FROM public.tb_school_late_fee_rules ORDER BY school_id;

    INSERT INTO public.tb_school_late_fee_rule_version_types (version_id, school_id, fee_type_id)
    SELECT v.version_id, v.school_id, t.fee_type_id FROM public.tb_school_late_fee_rule_versions v JOIN public.tb_fee_types t ON t.school_id = v.school_id AND t.applies_late_fee;

    -- ---------------------------------------------------------------------------------------------- verification
    SELECT coalesce(md5(string_agg(to_jsonb(p)::text, E'\n' ORDER BY payment_id)), '') INTO a_pay FROM public.tb_fee_payments p;
    SELECT coalesce(md5(string_agg((to_jsonb(l) - 'rule_version_id')::text, E'\n' ORDER BY late_fee_id)), '') INTO a_late FROM public.tb_fee_payment_late_fees l;
    SELECT count(*) INTO a_due FROM public.tb_student_fee_dues;
    SELECT coalesce(md5(string_agg(to_jsonb(r)::text, E'\n' ORDER BY school_id)), '') INTO a_rule FROM public.tb_school_late_fee_rules r;
    SELECT coalesce(md5(string_agg(to_jsonb(t)::text, E'\n' ORDER BY fee_type_id)), '') INTO a_type FROM public.tb_fee_types t;
    IF (a_pay, a_late, a_due, a_rule, a_type) IS DISTINCT FROM (b_pay, b_late, b_due, b_rule, b_type) THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: a payment, late fee row, due, rule or fee type changed. Everything is rolled back.';
    END IF;
    SELECT count(*) INTO v_rules FROM public.tb_school_late_fee_rules;
    SELECT count(*) INTO v_bad FROM public.tb_school_late_fee_rules r FULL JOIN public.tb_school_late_fee_rule_versions v ON v.school_id = r.school_id
     WHERE r.school_id IS NULL OR v.school_id IS NULL
        OR (v.is_enabled, v.rule_type, v.amount, v.percent, v.grace_days, v.cap_per_due, v.tax_applies) IS DISTINCT FROM (r.is_enabled, r.rule_type, r.amount, r.percent, r.grace_days, r.cap_per_due, r.tax_applies);
    IF v_bad <> 0 OR (SELECT count(*) FROM public.tb_school_late_fee_rule_versions) <> v_rules THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: version 1 does not match the existing rules. Everything is rolled back.';
    END IF;
    IF (SELECT count(*) FROM public.tb_school_late_fee_rule_version_types)
       <> (SELECT count(*) FROM public.tb_fee_types t JOIN public.tb_school_late_fee_rules r ON r.school_id = t.school_id WHERE t.applies_late_fee) THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: the ticked fee types were not all copied. Everything is rolled back.';
    END IF;
    RAISE NOTICE 'VERIFIED: % rule(s) became version 1, effective from the beginning; payments, late fee rows, dues, rules and fee types are unchanged.', v_rules;
END
$lfv$;

COMMIT;
