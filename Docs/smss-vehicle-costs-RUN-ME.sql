-- Script 46: which bus an expense or a driver's salary belongs to (vehicle earnings, stage V2; Docs/vehicle-earnings-design.md). Safe to run again.
-- Run it AFTER script 45 and BEFORE the API build that maps these columns. It changes NO amount, date, category or voucher.
--   tb_finance_categories.is_transport : the school marks its transport expense categories (Fuel, Repairs and so on)
--   tb_school_expenses.vehicle_id      : optional; can be set or corrected on an existing expense
--   tb_salary_payments.vehicle_id      : the driver's bus when the salary was recorded. Payments made before this script get the driver's CURRENT bus,
--                                        which may be wrong for a driver who has moved. That fill runs once, when the column is added.
BEGIN;

ALTER TABLE public.tb_finance_categories ADD COLUMN IF NOT EXISTS is_transport boolean NOT NULL DEFAULT false;
ALTER TABLE public.tb_school_expenses    ADD COLUMN IF NOT EXISTS vehicle_id bigint;

DO $salary$
DECLARE
    v_filled bigint;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'tb_salary_payments' AND column_name = 'vehicle_id') THEN
        ALTER TABLE public.tb_salary_payments ADD COLUMN vehicle_id bigint;
        UPDATE public.tb_salary_payments p SET vehicle_id = d.vehicle_id
          FROM public.tb_drivers d
         WHERE d.school_id = p.school_id AND d.driver_id = p.employee_id AND d.vehicle_id IS NOT NULL;
        GET DIAGNOSTICS v_filled = ROW_COUNT;
        RAISE NOTICE 'Salary payments given the driver''s current bus: %', v_filled;
    END IF;
END
$salary$;

DO $keys$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_tb_finance_categories_transport') THEN
        ALTER TABLE public.tb_finance_categories ADD CONSTRAINT ck_tb_finance_categories_transport CHECK (NOT is_transport OR kind = 'EXPENSE');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tb_school_expenses_vehicle') THEN
        ALTER TABLE public.tb_school_expenses ADD CONSTRAINT fk_tb_school_expenses_vehicle
            FOREIGN KEY (school_id, vehicle_id) REFERENCES public.tb_vehicles (school_id, vehicle_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tb_salary_payments_vehicle') THEN
        ALTER TABLE public.tb_salary_payments ADD CONSTRAINT fk_tb_salary_payments_vehicle
            FOREIGN KEY (school_id, vehicle_id) REFERENCES public.tb_vehicles (school_id, vehicle_id);
    END IF;
END
$keys$;

CREATE INDEX IF NOT EXISTS ix_tb_school_expenses_vehicle ON public.tb_school_expenses (school_id, vehicle_id) WHERE vehicle_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_tb_salary_payments_vehicle ON public.tb_salary_payments (school_id, vehicle_id) WHERE vehicle_id IS NOT NULL;

COMMIT;
