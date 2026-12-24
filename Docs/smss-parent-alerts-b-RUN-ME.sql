-- =====================================================================================================================
-- Script 41: parent notices, stage B (absence today). Written 23 Dec 2026. Safe to re-run (a second run says ALREADY MIGRATED).
-- Take a pg_dump first. One transaction: if anything raises, nothing was changed. pgAdmin's Query Tool works (no psql commands).
--
-- What it adds
--   1. tb_school_notification_settings: absent_alert_enabled (default FALSE: off), absent_alert_send_time (default 11:00, India time),
--      last_absent_alert_run_date. Existing rows keep every other value; nothing is switched on for any school.
--   2. tb_parent_alert_log: one row per automatic WhatsApp notice to a student's primary guardian. UNIQUE (student_id, alert_type, period_key)
--      is the database's guarantee of ONE message per student per date (ABSENT) and, in script 42, per month (FEE_DUE). No number, name or text in it.
--
-- Needs: script 6 (push notifications: tb_school_notification_settings), tb_students, tb_guardians, tb_message_deliveries (script 26).
-- API: run it BEFORE starting a build that maps these columns / this table.
-- Undo (only if nothing depends on it): DROP TABLE public.tb_parent_alert_log;
--   ALTER TABLE public.tb_school_notification_settings DROP COLUMN absent_alert_enabled, DROP COLUMN absent_alert_send_time, DROP COLUMN last_absent_alert_run_date;
-- =====================================================================================================================
BEGIN;

DO $pre$
BEGIN
    IF to_regclass('public.tb_school_notification_settings') IS NULL THEN RAISE EXCEPTION 'PRE-CHECK FAILED: tb_school_notification_settings is missing (script 6). Nothing was changed.'; END IF;
    IF to_regclass('public.tb_students') IS NULL OR to_regclass('public.tb_guardians') IS NULL OR to_regclass('public.tb_schools') IS NULL THEN RAISE EXCEPTION 'PRE-CHECK FAILED: tb_students / tb_guardians / tb_schools missing. Nothing was changed.'; END IF;
    IF to_regclass('public.tb_message_deliveries') IS NULL THEN RAISE EXCEPTION 'PRE-CHECK FAILED: tb_message_deliveries is missing (script 26). Nothing was changed.'; END IF;
END
$pre$;

DO $mig$
DECLARE v_done boolean;
BEGIN
    v_done := EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_school_notification_settings' AND column_name = 'absent_alert_enabled')
          AND to_regclass('public.tb_parent_alert_log') IS NOT NULL;
    IF v_done THEN RAISE NOTICE 'ALREADY MIGRATED (script 41): nothing changed.'; END IF;
END
$mig$;

ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS absent_alert_enabled       boolean NOT NULL DEFAULT false;
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS absent_alert_send_time     time    NOT NULL DEFAULT '11:00';
ALTER TABLE public.tb_school_notification_settings ADD COLUMN IF NOT EXISTS last_absent_alert_run_date date   NULL;

CREATE TABLE IF NOT EXISTS public.tb_parent_alert_log (
    alert_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id    varchar(100) NOT NULL,
    student_id   varchar(20)  NOT NULL,
    guardian_id  bigint       NULL,
    alert_type   varchar(12)  NOT NULL,            -- ABSENT (period_key = the India date) | FEE_DUE (period_key = first day of the India month)
    period_key   date         NOT NULL,
    status       varchar(10)  NOT NULL,            -- PENDING (claimed, being sent) | SENT | SKIPPED (see skip_reason) | FAILED (retried up to the attempt cap)
    skip_reason  varchar(30)  NULL,                -- NO_GUARDIAN, INACTIVE, NO_CONSENT, NO_NUMBER, CHANNEL_OFF, ...
    attempts     smallint     NOT NULL DEFAULT 1,
    delivery_id  bigint       NULL,                -- the tb_message_deliveries row of the (last) send
    created_at   timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at   timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_tb_parent_alert_log_school   FOREIGN KEY (school_id)   REFERENCES public.tb_schools (school_id),
    CONSTRAINT fk_tb_parent_alert_log_student  FOREIGN KEY (student_id)  REFERENCES public.tb_students (student_id),
    CONSTRAINT fk_tb_parent_alert_log_guardian FOREIGN KEY (guardian_id) REFERENCES public.tb_guardians (guardian_id),
    CONSTRAINT fk_tb_parent_alert_log_delivery FOREIGN KEY (delivery_id) REFERENCES public.tb_message_deliveries (delivery_id),
    CONSTRAINT uq_tb_parent_alert_log_student_type_period UNIQUE (student_id, alert_type, period_key),
    CONSTRAINT chk_tb_parent_alert_log_type     CHECK (alert_type IN ('ABSENT', 'FEE_DUE')),
    CONSTRAINT chk_tb_parent_alert_log_status   CHECK (status IN ('PENDING', 'SENT', 'SKIPPED', 'FAILED')),
    CONSTRAINT chk_tb_parent_alert_log_attempts CHECK (attempts >= 1),
    CONSTRAINT chk_tb_parent_alert_log_skip     CHECK (status <> 'SKIPPED' OR skip_reason IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_tb_parent_alert_log_school ON public.tb_parent_alert_log (school_id, alert_type, period_key);

-- post-check
DO $post$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_school_notification_settings' AND column_name = 'last_absent_alert_run_date')
       OR to_regclass('public.tb_parent_alert_log') IS NULL THEN RAISE EXCEPTION 'POST-CHECK FAILED: the objects were not created.'; END IF;
    IF EXISTS (SELECT 1 FROM public.tb_school_notification_settings WHERE absent_alert_enabled) THEN RAISE EXCEPTION 'POST-CHECK FAILED: a school has absence notices on after the migration.'; END IF;
END
$post$;

COMMIT;
