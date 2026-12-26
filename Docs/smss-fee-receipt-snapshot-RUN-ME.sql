-- =====================================================================================================================
-- RUN-ME: receipt snapshot  (one self-contained file for pgAdmin's Query Tool; single transaction)
--
-- WHY: a reprinted fee receipt was worked out again from today's data, so "paid to date", the installment amount, names, the school's address and so on could differ from the paper the parent was given.
-- WHAT IT DOES: adds tb_fee_payments.receipt_snapshot (jsonb, NULL). The API fills it when a payment is taken. NOTHING IS BACKFILLED: a payment without a snapshot is still worked out as before.
-- BEFORE YOU RUN IT: take a pg_dump backup and check the database name it prints.
-- DEPLOY ORDER: run this BEFORE the API build that maps the column.
-- RE-RUNNING IT: safe; a second run changes nothing and prints "ALREADY MIGRATED: nothing changed".
-- ROLL BACK (loses the snapshots): ALTER TABLE public.tb_fee_payments DROP COLUMN receipt_snapshot;
-- =====================================================================================================================

BEGIN;

DO $$
BEGIN
    RAISE NOTICE 'Database: %', current_database();
    IF to_regclass('public.tb_fee_payments') IS NULL THEN
        RAISE EXCEPTION 'tb_fee_payments does not exist: run the earlier scripts of Docs/deploy-order.md first';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_fee_payments' AND column_name = 'receipt_snapshot') THEN
        RAISE NOTICE 'ALREADY MIGRATED: nothing changed';
        RETURN;
    END IF;
    ALTER TABLE public.tb_fee_payments ADD COLUMN receipt_snapshot jsonb;
    RAISE NOTICE 'Added tb_fee_payments.receipt_snapshot';
END $$;

COMMIT;
