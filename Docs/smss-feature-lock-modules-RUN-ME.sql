-- ====================================================================================================================
-- Script 39: every school module is lockable (design: Docs/feature-lock-design.md). Run AFTER script 38. Take a pg_dump first.
--
-- * tb_school_features gets is_enabled: a school row now FORCES a feature open (true; with enabled_until = a trial) or
--   locked (false). With no row the feature follows lut_features.is_default. Existing rows become true.
-- * lut_features gets feature_area (the card's grouping) and 13 more features, all open by default.
-- * The audit table also accepts RESET (the school goes back to the default).
-- * Existing schools see no change.
--
-- Run it BEFORE starting the API build that uses it. Do NOT go back to the older API build after locking anything with
-- the new one: the older build reads a "locked" row as unlocked. Safe to run again: it prints ALREADY MIGRATED.
-- ====================================================================================================================
BEGIN;
DO $feat39$
DECLARE
    v_tidied bigint;
BEGIN
    RAISE NOTICE 'Connected to database: %   (server port %, user %)', current_database(), inet_server_port(), current_user;
    IF to_regclass('public.tb_school_features') IS NULL THEN
        RAISE EXCEPTION 'Script 38 (feature lock) has not run on this database. Nothing was changed.';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_school_features' AND column_name = 'is_enabled') THEN
        RAISE NOTICE 'ALREADY MIGRATED: nothing changed';
        RETURN;
    END IF;

    -- A trial date on a feature that is open by default has no effect today (the default wins). Under the new rule the row wins, so such a
    -- row would lock the school on that date. Remove it: the school then follows the default, exactly as it behaves now.
    DELETE FROM public.tb_school_features g USING public.lut_features f
     WHERE g.feature_id = f.feature_id AND f.is_default AND g.enabled_until IS NOT NULL;
    GET DIAGNOSTICS v_tidied = ROW_COUNT;

    ALTER TABLE public.tb_school_features ADD COLUMN is_enabled BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE public.tb_school_features ADD CONSTRAINT chk_tb_school_features_trial CHECK (is_enabled OR enabled_until IS NULL);

    ALTER TABLE public.tb_school_feature_audit DROP CONSTRAINT chk_tb_school_feature_audit_action;
    ALTER TABLE public.tb_school_feature_audit ADD CONSTRAINT chk_tb_school_feature_audit_action CHECK (action IN ('UNLOCK', 'LOCK', 'RESET'));

    ALTER TABLE public.lut_features ADD COLUMN feature_area VARCHAR(30) NOT NULL DEFAULT 'Other';

    INSERT INTO public.lut_features (feature_code, feature_name, is_default, display_order) VALUES
        ('STUDENTS',      'Students and admissions', TRUE, 0),
        ('FEE_SETUP',     'Fee Setup',               TRUE, 0),
        ('FEES',          'Fees',                    TRUE, 0),
        ('TIMETABLE',     'Timetable',               TRUE, 0),
        ('ATTENDANCE',    'Attendance',              TRUE, 0),
        ('HOMEWORK',      'Homework',                TRUE, 0),
        ('ASSESSMENTS',   'Assessments',             TRUE, 0),
        ('EMPLOYEES',     'Employees',               TRUE, 0),
        ('LEAVE',         'Leave',                   TRUE, 0),
        ('NOTICES',       'Notices',                 TRUE, 0),
        ('CALENDAR',      'Calendar',                TRUE, 0),
        ('TRANSPORT',     'Transport',               TRUE, 0),
        ('LIVE_TRACKING', 'Live Dashboard',          TRUE, 0);

    -- area and order of all twenty, as the card shows them (is_default of the first seven is NOT touched)
    UPDATE public.lut_features f SET feature_area = v.area, display_order = v.ord
      FROM (VALUES
        ('STUDENTS', 'Students', 1), ('PROMOTION', 'Students', 2), ('STUDENT_LEAVING', 'Students', 3), ('SECTION_CHANGE', 'Students', 4), ('TRANSFER_CERTIFICATES', 'Students', 5),
        ('FEE_SETUP', 'Fees', 6), ('FEES', 'Fees', 7), ('FINANCE', 'Fees', 8),
        ('TIMETABLE', 'Academics', 9), ('ATTENDANCE', 'Academics', 10), ('HOMEWORK', 'Academics', 11), ('ASSESSMENTS', 'Academics', 12), ('EXAMINATIONS', 'Academics', 13),
        ('EMPLOYEES', 'Staff', 14), ('LEAVE', 'Staff', 15),
        ('NOTICES', 'Communication', 16), ('CALENDAR', 'Communication', 17),
        ('TRANSPORT', 'Transport', 18), ('LIVE_TRACKING', 'Transport', 19),
        ('INVENTORY', 'Operations', 20)
      ) AS v(code, area, ord)
     WHERE f.feature_code = v.code;

    IF (SELECT count(*) FROM public.lut_features) <> 20 OR EXISTS (SELECT 1 FROM public.lut_features WHERE feature_area = 'Other') THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: lut_features does not hold the twenty features. Nothing was changed.';
    END IF;
    RAISE NOTICE 'MIGRATED: 20 features. Trial rows removed from default features: %.', v_tidied;
END
$feat39$;
COMMIT;
