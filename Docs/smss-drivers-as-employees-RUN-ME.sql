-- =====================================================================================================================
-- RUN-ME: Drivers become employees  (one self-contained file for pgAdmin's Query Tool; single transaction)
-- Design: Docs/drivers-as-employees-design.md and the owner's decisions of 8 Dec 2026. Deploy-order number 35.
--
-- WHAT IT DOES
--   Every existing driver gets an employee record whose employee_id IS the driver id, so logins, passwords, duty history, live location and the mobile app keep working.
--   type Non-Teaching, designation "Driver", department "Transport" (both added to a school that lacks them, reactivated if inactive), employment status Active,
--   Active / Inactive copied from the driver, with the driver's mobile, e-mail, address and photo.
--   tb_drivers        keeps the licence, vehicle, areas and driver status, and gains a foreign key to the employee record. Its old name / mobile / address columns
--                     become optional: the new API stops writing them. A later script drops them.
--
-- DATE OF BIRTH AND DATE OF JOINING are required on an employee record and the driver table never had them. NOTHING IS INVENTED: type them into the block
-- marked FILL IN below, one line per driver. Run it once with the block empty and it lists every driver that needs a line (with a line to copy), changing nothing.
--
-- IT REFUSES TO CHANGE ANYTHING, and lists every problem, when: a driver has no line or a missing / impossible date; a name cannot be split into first and last
-- (give both in the line); a line names an unknown driver or is repeated; the driver's e-mail is already on an employee; an ACTIVE employee of the same school has
-- the driver's mobile (probably the same person entered twice: deactivate that employee record if it has no salary history, then run again); or the driver id is
-- already an employee id.
--
-- BEFORE YOU RUN IT
--   1. TAKE A pg_dump BACKUP FIRST, e.g.:  pg_dump -h localhost -U postgres -Fc -f smss-db-before-drivers.dump smss-db
--   2. Make sure you are connected to the RIGHT database: the script prints current_database() first.
--   NEEDS script 33. DEPLOY ORDER: stop the old API, run this, start the new API (a driver added by the old API after this script would be refused by the new key).
--
-- RE-RUNNING IT: safe; a second run changes nothing and prints "ALREADY MIGRATED: nothing changed".
-- HOW TO ROLL BACK: restore the pg_dump of step 1.
-- =====================================================================================================================

BEGIN;

CREATE TEMP TABLE _drv_values (driver_id varchar(20), first_name text, last_name text, date_of_birth date, date_of_joining date) ON COMMIT DROP;

-- ================================================== FILL IN ==========================================================
-- One line per driver: (driver id, first name, last name, date of birth, date of joining). Dates are 'YYYY-MM-DD'.
-- first name / last name may be NULL when the driver's stored full name has two or more words (the last word is the last name).
-- Remove the two dashes in front of the INSERT and of your lines; end the last line with a semicolon.
--
-- INSERT INTO _drv_values VALUES
--   ('ABC001DR001', NULL, NULL, DATE '1985-04-12', DATE '2022-06-01'),
--   ('ABC001DR002', 'Ramu', 'Kumar', DATE '1990-11-30', DATE '2024-01-15');
--
-- ================================================== END OF FILL IN ===================================================

CREATE TEMP TABLE _drv_state  (migrating boolean NOT NULL) ON COMMIT DROP;
CREATE TEMP TABLE _drv_before (what text PRIMARY KEY, rows bigint, fingerprint text) ON COMMIT DROP;
CREATE TEMP TABLE _drv_names  (driver_id varchar(20) PRIMARY KEY, first_name text, last_name text, date_of_birth date, date_of_joining date) ON COMMIT DROP;

DO $drv$
DECLARE
    r          record;
    v_bad      integer := 0;
    v_missing  integer := 0;
    v_active   integer;
BEGIN
    RAISE NOTICE 'Connected to database: %   (server port %, user %)', current_database(), inet_server_port(), current_user;
    RAISE NOTICE 'If this is not the database you meant to change, run ROLLBACK now.';
    IF to_regclass('public.tb_drivers') IS NULL OR to_regclass('public.tb_employees') IS NULL THEN
        RAISE EXCEPTION 'tb_drivers or tb_employees is missing. Nothing was changed.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_tb_employees_school_employee') THEN
        RAISE EXCEPTION 'Run script 33 (smss-fin-s1-salary-payroll-RUN-ME.sql) first. Nothing was changed.';
    END IF;

    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_tb_drivers_employee') THEN
        INSERT INTO _drv_state VALUES (false);
        RAISE NOTICE 'ALREADY MIGRATED: nothing changed';
        RETURN;
    END IF;
    INSERT INTO _drv_state VALUES (true);

    SELECT sid INTO v_active FROM public.lut_status WHERE sname = 'Active' AND stype = 'general status';
    IF v_active IS NULL OR NOT EXISTS (SELECT 1 FROM public.lut_employment_status WHERE status_code = 'ACTIVE') THEN
        RAISE EXCEPTION 'The Active status or the ACTIVE employment status is missing. Nothing was changed.';
    END IF;

    -- the names and dates that would be used
    INSERT INTO _drv_names
    SELECT d.driver_id,
           coalesce(nullif(btrim(v.first_name), ''),
                    CASE WHEN cardinality(w.words) >= 2 THEN array_to_string(w.words[1:cardinality(w.words) - 1], ' ')
                         WHEN nullif(btrim(v.last_name), '') IS NOT NULL THEN w.words[1] END),
           coalesce(nullif(btrim(v.last_name), ''), CASE WHEN cardinality(w.words) >= 2 THEN w.words[cardinality(w.words)] END),
           v.date_of_birth, v.date_of_joining
    FROM public.tb_drivers d
    CROSS JOIN LATERAL (SELECT regexp_split_to_array(btrim(d.full_name), '\s+') AS words) w
    LEFT JOIN LATERAL (SELECT * FROM _drv_values x WHERE x.driver_id = d.driver_id LIMIT 1) v ON true;

    -- 1. drivers with no line, or a line with a date left out
    FOR r IN SELECT d.driver_id, d.school_id, d.full_name FROM public.tb_drivers d JOIN _drv_names n USING (driver_id)
             WHERE n.date_of_birth IS NULL OR n.date_of_joining IS NULL ORDER BY d.school_id, d.driver_id LOOP
        v_missing := v_missing + 1;
        RAISE NOTICE 'NEEDS VALUES  school %  driver %  (%).  Add:  (''%'', NULL, NULL, DATE ''YYYY-MM-DD'', DATE ''YYYY-MM-DD''),', r.school_id, r.driver_id, r.full_name, r.driver_id;
    END LOOP;

    FOR r IN
        SELECT format('the block names an unknown driver id %s', v.driver_id) AS problem FROM _drv_values v WHERE NOT EXISTS (SELECT 1 FROM public.tb_drivers d WHERE d.driver_id = v.driver_id)
        UNION ALL
        SELECT format('the block lists driver %s more than once', v.driver_id) FROM _drv_values v GROUP BY v.driver_id HAVING count(*) > 1
        UNION ALL
        SELECT format('driver %s: date of birth %s is not in the past', n.driver_id, n.date_of_birth) FROM _drv_names n WHERE n.date_of_birth >= current_date
        UNION ALL
        SELECT format('driver %s: date of joining %s is before the date of birth %s', n.driver_id, n.date_of_joining, n.date_of_birth) FROM _drv_names n WHERE n.date_of_joining < n.date_of_birth
        UNION ALL
        SELECT format('driver %s: the name "%s" cannot be split, give the first and last name in the block', d.driver_id, d.full_name)
        FROM public.tb_drivers d JOIN _drv_names n USING (driver_id) WHERE n.first_name IS NULL OR n.last_name IS NULL
        UNION ALL
        SELECT format('driver %s: the first or last name is longer than 100 characters', n.driver_id) FROM _drv_names n WHERE length(n.first_name) > 100 OR length(n.last_name) > 100
        UNION ALL
        SELECT format('driver %s is already an employee id', d.driver_id) FROM public.tb_drivers d JOIN public.tb_employees e ON e.employee_id = d.driver_id
        UNION ALL
        SELECT format('driver %s: the e-mail %s is already on employee %s (clear or change one of the two)', d.driver_id, d.email, e.employee_id)
        FROM public.tb_drivers d JOIN public.tb_employees e ON e.school_id = d.school_id AND lower(e.email) = lower(d.email) WHERE e.employee_id <> d.driver_id
        UNION ALL
        SELECT format('driver %s: active employee %s (%s %s) has the same mobile %s; if it is the same person, deactivate that employee record and run again', d.driver_id, e.employee_id, e.first_name, e.last_name, d.mobile_number)
        FROM public.tb_drivers d JOIN public.tb_employees e ON e.school_id = d.school_id AND e.mobile_number = d.mobile_number AND e.status_id = v_active WHERE e.employee_id <> d.driver_id
    LOOP
        v_bad := v_bad + 1;
        RAISE NOTICE 'PROBLEM: %', r.problem;
    END LOOP;

    IF v_missing > 0 OR v_bad > 0 THEN
        RAISE EXCEPTION 'NOT MIGRATED: % driver(s) need a date of birth / joining date and % other problem(s), listed above. Nothing was changed.', v_missing, v_bad;
    END IF;
    RAISE NOTICE 'PRE-CHECK: % driver(s), no problems.', (SELECT count(*) FROM public.tb_drivers);

    INSERT INTO _drv_before SELECT 'tb_users',                 count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_users t;
    INSERT INTO _drv_before SELECT 'tb_user_roles',            count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_user_roles t;
    INSERT INTO _drv_before SELECT 'tb_drivers',               count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_drivers t;
    INSERT INTO _drv_before SELECT 'tb_driver_areas',          count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_driver_areas t;
    INSERT INTO _drv_before SELECT 'tb_driver_duty_sessions',  count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_driver_duty_sessions t;
    INSERT INTO _drv_before SELECT 'tb_driver_live_location',  count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_driver_live_location t;
    INSERT INTO _drv_before SELECT 'tb_employees',             count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') FROM public.tb_employees t;

    -- the designation and department every school with a driver needs
    UPDATE public.tb_employee_designations g SET status_id = v_active, updated_at = CURRENT_TIMESTAMP
    WHERE lower(g.designation_name) = 'driver' AND g.status_id IS DISTINCT FROM v_active AND EXISTS (SELECT 1 FROM public.tb_drivers d WHERE d.school_id = g.school_id);
    INSERT INTO public.tb_employee_designations (school_id, designation_name, status_id)
    SELECT DISTINCT d.school_id, 'Driver', v_active FROM public.tb_drivers d
    WHERE NOT EXISTS (SELECT 1 FROM public.tb_employee_designations g WHERE g.school_id = d.school_id AND lower(g.designation_name) = 'driver');

    UPDATE public.tb_employee_departments g SET status_id = v_active, updated_at = CURRENT_TIMESTAMP
    WHERE lower(g.department_name) = 'transport' AND g.status_id IS DISTINCT FROM v_active AND EXISTS (SELECT 1 FROM public.tb_drivers d WHERE d.school_id = g.school_id);
    INSERT INTO public.tb_employee_departments (school_id, department_name, status_id)
    SELECT DISTINCT d.school_id, 'Transport', v_active FROM public.tb_drivers d
    WHERE NOT EXISTS (SELECT 1 FROM public.tb_employee_departments g WHERE g.school_id = d.school_id AND lower(g.department_name) = 'transport');

    INSERT INTO public.tb_employees (employee_id, school_id, designation_id, department_id, employment_status_id, employee_type, first_name, last_name,
                                     date_of_birth, email, mobile_number, address, date_of_joining, photo_path, status_id, created_at, updated_at)
    SELECT d.driver_id, d.school_id,
           (SELECT g.designation_id FROM public.tb_employee_designations g WHERE g.school_id = d.school_id AND lower(g.designation_name) = 'driver' ORDER BY g.designation_id LIMIT 1),
           (SELECT g.department_id FROM public.tb_employee_departments g WHERE g.school_id = d.school_id AND lower(g.department_name) = 'transport' ORDER BY g.department_id LIMIT 1),
           (SELECT s.employment_status_id FROM public.lut_employment_status s WHERE s.status_code = 'ACTIVE'),
           'Non-Teaching', n.first_name, n.last_name, n.date_of_birth, d.email, d.mobile_number, d.address, n.date_of_joining, d.photo_path, d.status_id, d.created_at, d.updated_at
    FROM public.tb_drivers d JOIN _drv_names n USING (driver_id);

    ALTER TABLE public.tb_drivers ADD CONSTRAINT fk_tb_drivers_employee FOREIGN KEY (school_id, driver_id) REFERENCES public.tb_employees (school_id, employee_id);
    ALTER TABLE public.tb_drivers ALTER COLUMN full_name DROP NOT NULL;
    ALTER TABLE public.tb_drivers ALTER COLUMN mobile_number DROP NOT NULL;
    ALTER TABLE public.tb_drivers ALTER COLUMN address DROP NOT NULL;
END
$drv$;

DO $drvv$
DECLARE
    b       record;
    v_rows  bigint;
    v_print text;
    v_new   bigint;
BEGIN
    IF NOT (SELECT migrating FROM _drv_state) THEN RETURN; END IF;
    SELECT count(*) INTO v_new FROM public.tb_drivers;
    FOR b IN SELECT * FROM _drv_before ORDER BY what LOOP
        IF b.what = 'tb_employees' THEN
            -- the employees that were there before are untouched; exactly one was added per driver
            SELECT count(*), coalesce(md5(string_agg(t::text, E'\n' ORDER BY t::text)), '') INTO v_rows, v_print
            FROM public.tb_employees t WHERE NOT EXISTS (SELECT 1 FROM public.tb_drivers d WHERE d.driver_id = t.employee_id);
            IF v_rows <> b.rows OR v_print <> b.fingerprint OR (SELECT count(*) FROM public.tb_employees) <> b.rows + v_new THEN
                RAISE EXCEPTION 'VERIFICATION FAILED: tb_employees is not as expected. Everything is rolled back.';
            END IF;
        ELSE
            EXECUTE format('SELECT count(*), coalesce(md5(string_agg(t::text, E''\n'' ORDER BY t::text)), '''') FROM public.%I t', b.what) INTO v_rows, v_print;
            IF v_rows <> b.rows OR v_print <> b.fingerprint THEN
                RAISE EXCEPTION 'VERIFICATION FAILED: % changed. Everything is rolled back.', b.what;
            END IF;
        END IF;
        RAISE NOTICE 'FINGERPRINT %: % row(s) before, unchanged %', b.what, b.rows, b.fingerprint;
    END LOOP;
    IF EXISTS (SELECT 1 FROM public.tb_drivers d WHERE NOT EXISTS (SELECT 1 FROM public.tb_employees e WHERE e.school_id = d.school_id AND e.employee_id = d.driver_id)) THEN
        RAISE EXCEPTION 'VERIFICATION FAILED: a driver has no employee record. Everything is rolled back.';
    END IF;
    RAISE NOTICE 'VERIFIED: % driver(s), each with one employee record under the same id; logins, roles, areas and duty history unchanged.', v_new;
END
$drvv$;

COMMIT;

SELECT d.school_id, d.driver_id, e.first_name, e.last_name, e.date_of_birth, e.date_of_joining
FROM public.tb_drivers d JOIN public.tb_employees e ON e.school_id = d.school_id AND e.employee_id = d.driver_id
ORDER BY d.school_id, d.driver_id;
