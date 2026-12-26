-- =====================================================================================================================
-- Script 43: parent push notifications (Docs/parent-push-notifications-design.md section 3). Written 24 Dec 2026.
-- Safe to re-run (a second run changes nothing). One transaction: if anything raises, nothing was changed.
-- BACK UP FIRST:  pg_dump -Fc -h <host> -U <user> -d <db> -f smss-before-push-parents.dump
--
-- ADDITIVE ONLY. No existing column, constraint or index is changed, and the only rows touched are the new fee_due_soon_days column of schools with reminders on,
-- so the API build that is already deployed keeps working.
--   tb_school_notification_settings
--     fee_reminder_time_2, fee_reminder_time_3   time      NULL (empty = no 2nd / 3rd reminder). NO database default ON PURPOSE: every existing school
--                                                          keeps one reminder a day; the new API gives a school saving its FIRST settings 14:00 and 18:00.
--     fee_due_soon_days       smallint NOT NULL DEFAULT 4  (0 = no "due soon" message; CHECK 0..30). Schools that ALREADY have fee reminders switched on
--                                                          are set to 0 by the first run, so nobody starts getting a new kind of message unasked.
--     fee_overdue_max_days    smallint NULL                (empty = no cap; CHECK 1..365)
--     last_fee_reminder_slot  smallint NULL                (CHECK 1..3)
--     absent_push_enabled, notice_push_enabled  boolean NOT NULL DEFAULT false (off)
--   tb_push_notification_log
--     slot smallint NOT NULL DEFAULT 0, student_ids varchar(20)[] NULL, notice_id bigint NULL
--     uq_tb_push_log_user_slot    one fee row per user, type, day and slot (rows with no student_id and no notice_id)
--     uq_tb_push_log_notice_user  one row per notice and user
--     The old UNIQUE (student_id, notification_type, notify_date) STAYS: the deployed build's ON CONFLICT needs it.
--   tb_notices
--     push_requested_at timestamptz NULL  (empty on every existing notice, so old notices are never pushed)
--
-- Needs: scripts 6 (push notifications), 41 and 42 (parent alerts). Run it BEFORE starting a build that maps these columns.
-- Undo: DROP INDEX public.uq_tb_push_log_user_slot, public.uq_tb_push_log_notice_user;
--       ALTER TABLE public.tb_push_notification_log DROP COLUMN slot, DROP COLUMN student_ids, DROP COLUMN notice_id;
--       ALTER TABLE public.tb_school_notification_settings DROP COLUMN fee_reminder_time_2, DROP COLUMN fee_reminder_time_3, DROP COLUMN fee_due_soon_days,
--           DROP COLUMN fee_overdue_max_days, DROP COLUMN last_fee_reminder_slot, DROP COLUMN absent_push_enabled, DROP COLUMN notice_push_enabled;
--       ALTER TABLE public.tb_notices DROP COLUMN push_requested_at;
-- =====================================================================================================================
BEGIN;

CREATE TEMP TABLE _pp_state (migrating boolean NOT NULL, settings_rows bigint, log_rows bigint, notice_rows bigint) ON COMMIT DROP;

DO $pre$
BEGIN
    IF to_regclass('public.tb_push_notification_log') IS NULL OR to_regclass('public.tb_school_notification_settings') IS NULL THEN
        RAISE EXCEPTION 'PRE-CHECK FAILED: the push notification tables are missing (script 6 first). Nothing was changed.';
    END IF;
    IF to_regclass('public.tb_parent_alert_log') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_school_notification_settings' AND column_name = 'last_fee_due_alert_run_month') THEN
        RAISE EXCEPTION 'PRE-CHECK FAILED: run scripts 41 and 42 (parent alerts) first. Nothing was changed.';
    END IF;
    IF to_regclass('public.tb_notices') IS NULL THEN RAISE EXCEPTION 'PRE-CHECK FAILED: tb_notices is missing. Nothing was changed.'; END IF;

    INSERT INTO _pp_state
    SELECT NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_school_notification_settings' AND column_name = 'notice_push_enabled'),
           (SELECT count(*) FROM public.tb_school_notification_settings), (SELECT count(*) FROM public.tb_push_notification_log), (SELECT count(*) FROM public.tb_notices);
    IF NOT (SELECT migrating FROM _pp_state) THEN RAISE NOTICE 'ALREADY MIGRATED (script 43): nothing changes.'; END IF;
END
$pre$;

ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS fee_reminder_time_2    time     NULL;
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS fee_reminder_time_3    time     NULL;
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS fee_due_soon_days      smallint NOT NULL DEFAULT 4;
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS fee_overdue_max_days   smallint NULL;
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS last_fee_reminder_slot smallint NULL;
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS absent_push_enabled    boolean  NOT NULL DEFAULT false;
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS notice_push_enabled    boolean  NOT NULL DEFAULT false;

-- first run only: a school that later chooses a number of days keeps it when the script is run again
UPDATE public.tb_school_notification_settings SET fee_due_soon_days = 0
    WHERE fee_reminder_enabled AND (SELECT migrating FROM _pp_state);

DO $ck$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_school_notif_due_soon') THEN
        ALTER TABLE public.tb_school_notification_settings ADD CONSTRAINT chk_tb_school_notif_due_soon CHECK (fee_due_soon_days BETWEEN 0 AND 30);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_school_notif_overdue_max') THEN
        ALTER TABLE public.tb_school_notification_settings ADD CONSTRAINT chk_tb_school_notif_overdue_max CHECK (fee_overdue_max_days BETWEEN 1 AND 365);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_school_notif_last_slot') THEN
        ALTER TABLE public.tb_school_notification_settings ADD CONSTRAINT chk_tb_school_notif_last_slot CHECK (last_fee_reminder_slot BETWEEN 1 AND 3);
    END IF;
END
$ck$;

ALTER TABLE public.tb_push_notification_log ADD COLUMN IF NOT EXISTS slot        smallint      NOT NULL DEFAULT 0;
ALTER TABLE public.tb_push_notification_log ADD COLUMN IF NOT EXISTS student_ids varchar(20)[] NULL;
ALTER TABLE public.tb_push_notification_log ADD COLUMN IF NOT EXISTS notice_id   bigint        NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_tb_push_log_user_slot ON public.tb_push_notification_log (user_id, notification_type, notify_date, slot)
    WHERE student_id IS NULL AND notice_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_tb_push_log_notice_user ON public.tb_push_notification_log (notice_id, user_id)
    WHERE notice_id IS NOT NULL;

ALTER TABLE public.tb_notices ADD COLUMN IF NOT EXISTS push_requested_at timestamptz NULL;

-- post-check
DO $post$
BEGIN
    IF to_regclass('public.uq_tb_push_log_user_slot') IS NULL OR to_regclass('public.uq_tb_push_log_notice_user') IS NULL
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_tb_push_log_student_type_day') THEN
        RAISE EXCEPTION 'POST-CHECK FAILED: a unique rule is missing.';
    END IF;
    IF (SELECT count(*) FROM public.tb_school_notification_settings) <> (SELECT settings_rows FROM _pp_state)
       OR (SELECT count(*) FROM public.tb_push_notification_log) <> (SELECT log_rows FROM _pp_state)
       OR (SELECT count(*) FROM public.tb_notices) <> (SELECT notice_rows FROM _pp_state) THEN
        RAISE EXCEPTION 'POST-CHECK FAILED: a row count changed.';
    END IF;
    IF (SELECT migrating FROM _pp_state) AND EXISTS (SELECT 1 FROM public.tb_school_notification_settings
            WHERE fee_reminder_time_2 IS NOT NULL OR fee_reminder_time_3 IS NOT NULL OR absent_push_enabled OR notice_push_enabled) THEN
        RAISE EXCEPTION 'POST-CHECK FAILED: an existing school got an extra reminder time or a push switched on.';
    END IF;
    IF (SELECT migrating FROM _pp_state) AND EXISTS (SELECT 1 FROM public.tb_school_notification_settings WHERE fee_reminder_enabled AND fee_due_soon_days <> 0) THEN
        RAISE EXCEPTION 'POST-CHECK FAILED: a school with reminders already on would start getting due-soon messages.';
    END IF;
END
$post$;

COMMIT;
