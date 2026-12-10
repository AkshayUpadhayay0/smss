-- ====================================================================================================================
-- Script 38: per-school feature lock (design: Docs/feature-lock-design.md). Take a pg_dump first.
--
-- Creates lut_features (the seven lockable features), tb_school_features (what a school has unlocked) and
-- tb_school_feature_audit (every lock and unlock). Every school that exists when the script FIRST runs is granted all
-- seven (permanent), except the platform school SUAD0000001. A second run prints ALREADY MIGRATED and grants nothing.
-- A feature is open when lut_features.is_default is true, or the school has a row whose enabled_until is NULL or not
-- before today (India date). PROMOTION and STUDENT_LEAVING start open for every school (is_default = TRUE).
--
-- Run BEFORE starting the API build that has the feature lock: that build reads these tables on every locked endpoint.
-- ====================================================================================================================
BEGIN;
DO $feat38$
DECLARE
    v_schools bigint;
    v_grants  bigint;
BEGIN
    RAISE NOTICE 'Connected to database: %   (server port %, user %)', current_database(), inet_server_port(), current_user;
    IF to_regclass('public.tb_schools') IS NULL OR to_regclass('public.tb_users') IS NULL THEN
        RAISE EXCEPTION 'tb_schools or tb_users is missing. Nothing was changed.';
    END IF;
    IF to_regclass('public.tb_school_features') IS NOT NULL THEN
        RAISE NOTICE 'ALREADY MIGRATED: nothing changed';
        RETURN;
    END IF;

    CREATE TABLE public.lut_features (
        feature_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        feature_code  VARCHAR(50)  NOT NULL UNIQUE,
        feature_name  VARCHAR(100) NOT NULL,
        is_default    BOOLEAN      NOT NULL DEFAULT FALSE,
        display_order SMALLINT     NOT NULL
    );

    INSERT INTO public.lut_features (feature_code, feature_name, is_default, display_order) VALUES
        ('EXAMINATIONS',          'Examinations',          FALSE, 1),
        ('FINANCE',               'Finance',               FALSE, 2),
        ('INVENTORY',             'Inventory',             FALSE, 3),
        ('PROMOTION',             'Promotion',             TRUE,  4),
        ('STUDENT_LEAVING',       'Student Leaving',       TRUE,  5),
        ('SECTION_CHANGE',        'Change Section',        FALSE, 6),
        ('TRANSFER_CERTIFICATES', 'Transfer Certificates', FALSE, 7);

    CREATE TABLE public.tb_school_features (
        school_feature_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        school_id     VARCHAR(100) NOT NULL REFERENCES public.tb_schools (school_id),
        feature_id    BIGINT       NOT NULL REFERENCES public.lut_features (feature_id),
        enabled_until DATE,
        updated_by    BIGINT       REFERENCES public.tb_users (user_id),
        created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
        updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
        CONSTRAINT uq_tb_school_features_school_feature UNIQUE (school_id, feature_id)
    );

    CREATE TABLE public.tb_school_feature_audit (
        audit_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        school_id     VARCHAR(100) NOT NULL REFERENCES public.tb_schools (school_id),
        feature_id    BIGINT       NOT NULL REFERENCES public.lut_features (feature_id),
        action        VARCHAR(10)  NOT NULL CONSTRAINT chk_tb_school_feature_audit_action CHECK (action IN ('UNLOCK', 'LOCK')),
        enabled_until DATE,
        changed_by    BIGINT       NOT NULL REFERENCES public.tb_users (user_id),
        changed_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
    );
    CREATE INDEX idx_tb_school_feature_audit_school ON public.tb_school_feature_audit (school_id, changed_at);

    -- the one-time grant: schools that already use the product keep everything. It writes no audit rows (no user did it).
    INSERT INTO public.tb_school_features (school_id, feature_id)
    SELECT s.school_id, f.feature_id
      FROM public.tb_schools s CROSS JOIN public.lut_features f
     WHERE s.school_id <> 'SUAD0000001';
    GET DIAGNOSTICS v_grants = ROW_COUNT;
    SELECT count(*) INTO v_schools FROM public.tb_schools WHERE school_id <> 'SUAD0000001';
    IF v_grants <> v_schools * 7 THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: % grants for % school(s). Everything is rolled back.', v_grants, v_schools;
    END IF;
    RAISE NOTICE 'MIGRATED: % existing school(s) granted all 7 features (% rows).', v_schools, v_grants;
END $feat38$;
COMMIT;

SELECT f.feature_code, f.is_default, (SELECT count(*) FROM public.tb_school_features s WHERE s.feature_id = f.feature_id) AS schools_unlocked
  FROM public.lut_features f
 ORDER BY f.display_order;
