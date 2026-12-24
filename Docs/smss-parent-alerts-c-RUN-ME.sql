-- =====================================================================================================================
-- Script 42: parent notices, stage C (fee due this month). Written 23 Dec 2026. Safe to re-run (a second run changes nothing).
-- Take a pg_dump first. One transaction: if anything raises, nothing was changed. pgAdmin's Query Tool works (no psql commands).
--
-- What it adds (all on tb_school_notification_settings; existing rows keep every value; no school is switched on)
--   fee_due_alert_enabled          boolean  NOT NULL DEFAULT false   (off)
--   fee_due_alert_day              smallint NOT NULL DEFAULT 1       (CHECK 1..28: every month has these days)
--   fee_due_alert_send_time        time     NOT NULL DEFAULT '10:00' (India time)
--   last_fee_due_alert_run_month   date     NULL                     (first day of the last month whose full run finished)
-- The one-message-per-student-per-month key is the existing UNIQUE (student_id, alert_type, period_key) of tb_parent_alert_log (script 41;
-- alert_type FEE_DUE, period_key = first day of the India month): nothing new is needed for it.
--
-- Needs: script 41. API: run it BEFORE starting a build that maps these columns.
-- Undo: ALTER TABLE public.tb_school_notification_settings DROP CONSTRAINT chk_tb_school_notif_fee_due_day, DROP COLUMN fee_due_alert_enabled, DROP COLUMN fee_due_alert_day, DROP COLUMN fee_due_alert_send_time, DROP COLUMN last_fee_due_alert_run_month;
-- =====================================================================================================================
BEGIN;

DO $pre$
BEGIN
    IF to_regclass('public.tb_parent_alert_log') IS NULL THEN RAISE EXCEPTION 'PRE-CHECK FAILED: tb_parent_alert_log is missing (script 41 first). Nothing was changed.'; END IF;
    IF to_regclass('public.tb_school_notification_settings') IS NULL THEN RAISE EXCEPTION 'PRE-CHECK FAILED: tb_school_notification_settings is missing. Nothing was changed.'; END IF;
END
$pre$;

DO $mig$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_school_notification_settings' AND column_name = 'last_fee_due_alert_run_month')
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_school_notif_fee_due_day') THEN
        RAISE NOTICE 'ALREADY MIGRATED (script 42): nothing changed.';
    END IF;
END
$mig$;

ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS fee_due_alert_enabled        boolean  NOT NULL DEFAULT false;
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS fee_due_alert_day            smallint NOT NULL DEFAULT 1;
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS fee_due_alert_send_time      time     NOT NULL DEFAULT '10:00';
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS last_fee_due_alert_run_month date     NULL;

DO $ck$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_school_notif_fee_due_day') THEN
        ALTER TABLE public.tb_school_notification_settings ADD CONSTRAINT chk_tb_school_notif_fee_due_day CHECK (fee_due_alert_day BETWEEN 1 AND 28);
    END IF;
END
$ck$;

-- post-check
DO $post$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_school_notification_settings' AND column_name = 'last_fee_due_alert_run_month')
       OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tb_school_notif_fee_due_day') THEN RAISE EXCEPTION 'POST-CHECK FAILED: the objects were not created.'; END IF;
    IF EXISTS (SELECT 1 FROM public.tb_school_notification_settings WHERE fee_due_alert_enabled) THEN RAISE EXCEPTION 'POST-CHECK FAILED: a school has fee notices on after the migration.'; END IF;
END
$post$;

COMMIT;
