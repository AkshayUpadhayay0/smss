-- ====================================================================================================================
-- SMSS: DELETE ALL SCHOOLS EXCEPT THE SUPER ADMIN'S OWN (SUAD0000001).        *** DESTRUCTIVE, IRREVERSIBLE ***
-- One plain SQL file for pgAdmin's Query Tool. No psql commands, no Python, no prompts. Same logic and safety rules as
-- Docs/smss-purge-all-schools-DESTRUCTIVE-RUN-ME.sql (see Docs/purge-all-schools.md). It does NOT take a backup: take your own first.
--
-- WHAT IT KEEPS: every lut_ table, the Super Admin user(s) (role named "Super Admin"), their role rows and tokens, the school row
--   such a user belongs to (SUAD0000001) and every row of that school, the EF migrations history table (if any), and every table
--   with no link to a school (enquiries, company tables, subscription pricing).
-- WHAT IT DELETES: every other school, and every row that belongs to it (NOT NULL school_id tables, tables hanging off them through
--   NOT NULL foreign keys, and the school users and their roles / tokens). Tenant tables are DISCOVERED from the schema each time.
--   That includes the feature lock's tb_school_features and tb_school_feature_audit (script 38); lut_features is kept.
-- APPEND-ONLY TABLES: tb_inv_stock_movements, tb_report_audit, tb_report_publication_students and tb_report_publications refuse
--   every DELETE through a trigger. Inside the one transaction, ONLY those four named triggers are switched off (an allow-list; never
--   all triggers, never a foreign-key trigger) and switched on again before the check; a rollback restores them too. Any other
--   delete trigger on a table being emptied STOPS the run.
-- IT STOPS AND CHANGES NOTHING if it meets a table it cannot classify (nullable school_id, a lookup table with school_id, only
--   nullable keys into a tenant table, a foreign-key cycle) or if a row that stays still points at a row that would go.
-- Before COMMIT it re-counts every kept table, the Super Admin rows and every trigger state; any difference raises and rolls back.
--
-- HOW TO RUN (pgAdmin shows only the LAST result of a run, so run the blocks one at a time):
--   1. Select from "SETUP" down to the end of "PART 1" and press F5. Safe any time: it only reads. The grid lists the schools
--      affected, then every table with the rows that WOULD be deleted, then the kept tables.
--   2. To delete: in PART 2 change  'NO'  to  'DELETE ALL SCHOOLS' , select "SETUP" and "PART 2" (SETUP is harmless to repeat),
--      press F5. If you press F5 with nothing selected, the whole file runs, but PART 2 does nothing while the phrase is 'NO'.
--   3. If ANY error appears, run   ROLLBACK;   first (the transaction is left open by pgAdmin), then read the message.
--   Files outside the database (school upload folders by school code) are NOT touched: delete them by hand.
-- ====================================================================================================================


-- ====================================================================================================================
-- SETUP  (creates temporary helpers in YOUR session only; changes no table of the database)
-- ====================================================================================================================
DROP TABLE IF EXISTS pg_temp.purge_protected_schools, pg_temp.purge_protected_users, pg_temp.purge_meta, pg_temp.purge_unknown,
                     pg_temp.purge_schools, pg_temp.purge_guard_allow, pg_temp.purge_trigger_state, pg_temp.purge_tables, pg_temp.purge_status;
CREATE TEMP TABLE purge_protected_schools (school_id varchar PRIMARY KEY);
CREATE TEMP TABLE purge_protected_users (user_id bigint PRIMARY KEY);
CREATE TEMP TABLE purge_meta (k text PRIMARY KEY, v bigint);
CREATE TEMP TABLE purge_unknown (tbl text, why text);
CREATE TEMP TABLE purge_schools (school_id varchar, school_code varchar, school_name varchar, status text);
CREATE TEMP TABLE purge_status (status text);
-- the ONLY triggers that may ever be switched off (table, trigger)
CREATE TEMP TABLE purge_guard_allow (tbl text, trg name);
INSERT INTO purge_guard_allow VALUES
    ('public.tb_inv_stock_movements',        'trg_tb_inv_stock_movements_no_change'),
    ('public.tb_report_audit',               'trg_tb_report_audit_append_only'),
    ('public.tb_report_publication_students','trg_tb_rps_immutable'),
    ('public.tb_report_publications',        'trg_tb_rp_guard');
CREATE TEMP TABLE purge_trigger_state (relid oid, tgname name, enabled "char");
CREATE TEMP TABLE purge_tables (
    tbl text PRIMARY KEY, relid oid NOT NULL, kind text NOT NULL, pred text, reason text,
    rows_total bigint, rows_del bigint, ord int, deleted bigint, rows_after bigint, guards name[]);

CREATE OR REPLACE FUNCTION pg_temp.purge_fkcond(p_con oid, p_child text, p_parent text) RETURNS text LANGUAGE sql AS $f$
    SELECT string_agg(format('%s.%I = %s.%I', p_child, cc.attname, p_parent, pc.attname), ' AND ' ORDER BY k.ord)
    FROM pg_constraint con
    CROSS JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS k(ck, pk, ord)
    JOIN pg_attribute cc ON cc.attrelid = con.conrelid AND cc.attnum = k.ck
    JOIN pg_attribute pc ON pc.attrelid = con.confrelid AND pc.attnum = k.pk
    WHERE con.oid = p_con $f$;

CREATE OR REPLACE FUNCTION pg_temp.purge_fk_allnotnull(p_con oid) RETURNS boolean LANGUAGE sql AS $f$
    SELECT bool_and(cc.attnotnull)
    FROM pg_constraint con
    CROSS JOIN LATERAL unnest(con.conkey) AS k(ck)
    JOIN pg_attribute cc ON cc.attrelid = con.conrelid AND cc.attnum = k.ck
    WHERE con.oid = p_con $f$;

-- PLAN: classify every table, count, pre-check, order. Reads the real tables, writes only the temp tables above.
CREATE OR REPLACE FUNCTION pg_temp.purge_plan(v_exec boolean) RETURNS void LANGUAGE plpgsql AS $plan$
DECLARE
    sa_role   bigint;
    n         bigint;
    r         record;
    f         record;
    x         record;
    has_school boolean; school_nn boolean;
    changed   boolean;
    pass_strict boolean;
    preds     text[];
    bad       text;
    undecided_parent boolean;
    u_pred    text;
    du        text;
    s_pred    text;
    reg_pred  text;
    sql       text;
    round_no  int := 0;
    list      text;
BEGIN
    DELETE FROM pg_temp.purge_protected_schools; DELETE FROM pg_temp.purge_protected_users; DELETE FROM pg_temp.purge_meta;
    DELETE FROM pg_temp.purge_unknown; DELETE FROM pg_temp.purge_schools; DELETE FROM pg_temp.purge_trigger_state; DELETE FROM pg_temp.purge_tables;

    -- protected: Super Admin users (role found by NAME), and the schools they belong to
    SELECT count(*), min(role_id) INTO n, sa_role FROM public.lut_roles WHERE role_name = 'Super Admin';
    IF n <> 1 THEN RAISE EXCEPTION 'STOP: lut_roles has % rows named Super Admin (expected exactly 1). Nothing was changed.', n; END IF;
    INSERT INTO pg_temp.purge_protected_users SELECT DISTINCT user_id FROM public.tb_user_roles WHERE role_id = sa_role;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN RAISE EXCEPTION 'STOP: no Super Admin user exists in this database. Wrong database? Nothing was changed.'; END IF;
    INSERT INTO pg_temp.purge_protected_schools
        SELECT DISTINCT u.school_id FROM public.tb_users u JOIN pg_temp.purge_protected_users p USING (user_id) WHERE u.school_id IS NOT NULL;

    s_pred := '@@.school_id NOT IN (SELECT school_id FROM pg_temp.purge_protected_schools)';
    u_pred := '(@@.school_id IS NOT NULL AND ' || s_pred || ' AND @@.user_id NOT IN (SELECT user_id FROM pg_temp.purge_protected_users))';
    du     := 'SELECT u.user_id FROM public.tb_users u WHERE ' || replace(u_pred, '@@', 'u');

    -- pass 1: classify by name and by school_id
    FOR r IN SELECT c.oid AS relid, c.relname, format('%I.%I', n.nspname, c.relname) AS q
             FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') ORDER BY c.relname
    LOOP
        has_school := NULL; school_nn := NULL;
        SELECT true, a.attnotnull INTO has_school, school_nn FROM pg_attribute a
         WHERE a.attrelid = r.relid AND a.attname = 'school_id' AND a.attnum > 0 AND NOT a.attisdropped;
        has_school := coalesce(has_school, false);
        reg_pred := CASE r.relname
            WHEN 'tb_users'                         THEN u_pred
            WHEN 'tb_user_roles'                    THEN '@@.user_id IN (' || du || ')'
            WHEN 'tb_refresh_tokens'                THEN '@@.user_id IN (' || du || ')'
            WHEN 'tb_user_action_tokens'            THEN '(@@.user_id IN (' || du || ') OR (@@.school_id IS NOT NULL AND ' || s_pred || '))'
            WHEN 'tb_subscription_invoices_legacy'  THEN '(@@.school_id IS NOT NULL AND ' || s_pred || ')'
            WHEN 'tb_subscription_payments_legacy'  THEN '(@@.school_id IS NOT NULL AND ' || s_pred || ')'
            WHEN 'tb_password_reset_audit'          THEN '(@@.target_user_id IN (' || du || ') OR @@.reset_by_user_id IN (' || du || ') OR (@@.school_id IS NOT NULL AND ' || s_pred || '))'
            END;
        IF r.relname LIKE 'lut\_%' OR lower(r.relname) = '__efmigrationshistory' THEN
            IF has_school THEN
                INSERT INTO pg_temp.purge_unknown VALUES (r.q, 'a lookup/history table that has a school_id column');
            END IF;
            INSERT INTO pg_temp.purge_tables (tbl, relid, kind, reason) VALUES (r.q, r.relid, 'KEEP',
                CASE WHEN r.relname LIKE 'lut\_%' THEN 'global lookup/master table' ELSE 'EF migrations history' END);
        ELSIF reg_pred IS NOT NULL THEN
            INSERT INTO pg_temp.purge_tables (tbl, relid, kind, pred, reason) VALUES (r.q, r.relid, 'MIXED', reg_pred, 'school rows and platform rows together (explicit rule)');
        ELSIF has_school AND school_nn THEN
            INSERT INTO pg_temp.purge_tables (tbl, relid, kind, pred, reason) VALUES (r.q, r.relid, 'TENANT', s_pred, 'NOT NULL school_id');
        ELSIF has_school THEN
            INSERT INTO pg_temp.purge_unknown VALUES (r.q, 'school_id is NULLABLE, so school rows and platform rows may be mixed, and no rule exists for it');
        ELSE
            INSERT INTO pg_temp.purge_tables (tbl, relid, kind) VALUES (r.q, r.relid, 'UNDECIDED');
        END IF;
    END LOOP;

    -- pass 2: tables without school_id that hang off a tenant table through NOT NULL foreign keys
    FOREACH pass_strict IN ARRAY ARRAY[true, false] LOOP
        LOOP
            changed := false;
            FOR x IN SELECT * FROM pg_temp.purge_tables WHERE kind = 'UNDECIDED' ORDER BY tbl LOOP
                preds := NULL; bad := NULL; undecided_parent := false;
                FOR f IN SELECT con.oid AS con_oid, con.conname, con.confrelid, par.kind AS pkind, par.pred AS ppred, par.tbl AS ptbl
                         FROM pg_constraint con JOIN pg_temp.purge_tables par ON par.relid = con.confrelid
                         WHERE con.contype = 'f' AND con.conrelid = x.relid AND con.confrelid <> x.relid
                         ORDER BY con.conname
                LOOP
                    IF f.pkind = 'UNDECIDED' THEN undecided_parent := true;
                    ELSIF f.pkind IN ('TENANT', 'CHILD') THEN
                        IF pg_temp.purge_fk_allnotnull(f.con_oid) THEN
                            preds := array_append(preds, format('EXISTS (SELECT 1 FROM %s x%s WHERE %s AND %s)', f.ptbl, f.confrelid,
                                        pg_temp.purge_fkcond(f.con_oid, '@@', 'x' || f.confrelid), replace(f.ppred, '@@', 'x' || f.confrelid)));
                        ELSE
                            bad := coalesce(bad || ', ', '') || f.conname;
                        END IF;
                    END IF;
                END LOOP;
                IF pass_strict AND undecided_parent THEN CONTINUE; END IF;
                IF bad IS NOT NULL THEN
                    INSERT INTO pg_temp.purge_unknown VALUES (x.tbl, 'no school_id, and a NULLABLE foreign key into a tenant table (' || bad || ')');
                    UPDATE pg_temp.purge_tables SET kind = 'UNKNOWN' WHERE tbl = x.tbl; changed := true;
                ELSIF preds IS NOT NULL THEN
                    UPDATE pg_temp.purge_tables SET kind = 'CHILD', pred = array_to_string(preds, ' OR '),
                           reason = 'NOT NULL foreign key into a tenant table' WHERE tbl = x.tbl;
                    changed := true;
                END IF;
            END LOOP;
            EXIT WHEN NOT changed;
        END LOOP;
    END LOOP;
    UPDATE pg_temp.purge_tables SET kind = 'KEEP', reason = 'no link to a school (platform table)' WHERE kind = 'UNDECIDED';

    -- the guard: refuse to continue on anything this script does not know how to handle
    IF EXISTS (SELECT 1 FROM pg_temp.purge_unknown) THEN
        SELECT string_agg(E'\n   ' || tbl || '  -  ' || why, '' ORDER BY tbl) INTO list FROM pg_temp.purge_unknown;
        RAISE EXCEPTION E'STOP: this script does not know how to handle these tables (nothing was changed):%\nAdd an explicit rule to the MIXED list in this file, or change the table.', list;
    END IF;

    -- a real run blocks writers on every table it will touch (readers still work) before it counts anything
    IF v_exec THEN
        FOR r IN SELECT tbl FROM pg_temp.purge_tables WHERE kind IN ('TENANT', 'CHILD', 'MIXED') ORDER BY tbl LOOP
            EXECUTE format('LOCK TABLE %s IN SHARE ROW EXCLUSIVE MODE', r.tbl);
        END LOOP;
    END IF;

    -- counts
    FOR r IN SELECT tbl, kind, pred FROM pg_temp.purge_tables ORDER BY tbl LOOP
        IF r.kind = 'KEEP' THEN
            EXECUTE format('SELECT count(*) FROM %s', r.tbl) INTO n;
            UPDATE pg_temp.purge_tables SET rows_total = n, rows_del = 0, rows_after = n WHERE tbl = r.tbl;
        ELSE
            EXECUTE format('SELECT count(*), count(*) FILTER (WHERE %s) FROM %s t', replace(r.pred, '@@', 't'), r.tbl) INTO n, bad;
            UPDATE pg_temp.purge_tables SET rows_total = n, rows_del = bad::bigint, rows_after = n - bad::bigint WHERE tbl = r.tbl;
        END IF;
    END LOOP;

    -- pre-check: no row that stays may point at a row that goes
    list := NULL;
    FOR f IN SELECT con.oid AS con_oid, con.conname, c.tbl AS ctbl, c.pred AS cpred, p.tbl AS ptbl, p.pred AS ppred
             FROM pg_constraint con
             JOIN pg_temp.purge_tables c ON c.relid = con.conrelid
             JOIN pg_temp.purge_tables p ON p.relid = con.confrelid
             WHERE con.contype = 'f' AND p.kind IN ('TENANT', 'CHILD', 'MIXED') AND p.rows_del > 0
             ORDER BY c.tbl, con.conname
    LOOP
        sql := format('SELECT count(*) FROM %s c WHERE EXISTS (SELECT 1 FROM %s p WHERE %s AND %s) AND NOT (%s)',
                      f.ctbl, f.ptbl, pg_temp.purge_fkcond(f.con_oid, 'c', 'p'), replace(f.ppred, '@@', 'p'),
                      CASE WHEN f.cpred IS NULL THEN 'false' ELSE replace(f.cpred, '@@', 'c') END);
        EXECUTE sql INTO n;
        IF n > 0 THEN list := coalesce(list, '') || format(E'\n   %s (%s) still points at rows of %s that would be deleted: %s rows', f.ctbl, f.conname, f.ptbl, n); END IF;
    END LOOP;
    IF list IS NOT NULL THEN
        RAISE EXCEPTION E'STOP: rows that would stay still depend on rows that would be deleted (nothing was changed):%', list;
    END IF;

    -- delete order from the real foreign keys: a table is freed once every table that points at it is done
    LOOP
        round_no := round_no + 1;
        UPDATE pg_temp.purge_tables t SET ord = round_no
         WHERE t.ord IS NULL AND t.kind IN ('TENANT', 'CHILD', 'MIXED')
           AND NOT EXISTS (SELECT 1 FROM pg_constraint con JOIN pg_temp.purge_tables ch ON ch.relid = con.conrelid
                            WHERE con.contype = 'f' AND con.confrelid = t.relid AND con.conrelid <> t.relid
                              AND ch.kind IN ('TENANT', 'CHILD', 'MIXED') AND ch.ord IS NULL);
        GET DIAGNOSTICS n = ROW_COUNT;
        IF n = 0 THEN
            SELECT string_agg(tbl, ', ' ORDER BY tbl) INTO list FROM pg_temp.purge_tables WHERE ord IS NULL AND kind IN ('TENANT', 'CHILD', 'MIXED');
            IF list IS NOT NULL THEN RAISE EXCEPTION 'STOP: foreign-key cycle between % - no safe delete order exists without disabling constraints. Nothing was changed.', list; END IF;
            EXIT;
        END IF;
    END LOOP;

    -- delete-blocking triggers on tables being emptied; only the four allow-listed ones may be switched off
    UPDATE pg_temp.purge_tables t SET guards = (
        SELECT array_agg(tg.tgname ORDER BY tg.tgname) FROM pg_trigger tg
         WHERE tg.tgrelid = t.relid AND NOT tg.tgisinternal AND tg.tgenabled <> 'D'
           AND (tg.tgtype & 1) = 1 AND (tg.tgtype & 2) = 2 AND (tg.tgtype & 8) = 8)
     WHERE t.kind IN ('TENANT', 'CHILD', 'MIXED');
    INSERT INTO pg_temp.purge_trigger_state
        SELECT tg.tgrelid, tg.tgname, tg.tgenabled FROM pg_trigger tg JOIN pg_temp.purge_tables t ON t.relid = tg.tgrelid WHERE NOT tg.tgisinternal;
    SELECT string_agg(E'\n   ' || t.tbl || ' trigger ' || g.tgname, '' ORDER BY t.tbl, g.tgname) INTO list
      FROM pg_temp.purge_tables t CROSS JOIN LATERAL unnest(t.guards) AS g(tgname)
     WHERE t.rows_del > 0 AND NOT EXISTS (SELECT 1 FROM pg_temp.purge_guard_allow a WHERE a.tbl = t.tbl AND a.trg = g.tgname);
    IF list IS NOT NULL THEN
        RAISE EXCEPTION E'STOP: these delete triggers are NOT on the allow-list of four, so they will not be switched off (nothing was changed):%', list;
    END IF;

    INSERT INTO pg_temp.purge_schools
        SELECT s.school_id, s.school_code, s.school_name, (SELECT st.sname FROM public.lut_status st WHERE st.sid = s.school_status_id)
          FROM public.tb_schools s WHERE s.school_id NOT IN (SELECT school_id FROM pg_temp.purge_protected_schools);

    INSERT INTO pg_temp.purge_meta VALUES
        ('protected_users', (SELECT count(*) FROM pg_temp.purge_protected_users)),
        ('protected_user_roles', (SELECT count(*) FROM public.tb_user_roles r JOIN pg_temp.purge_protected_users p USING (user_id))),
        ('protected_schools', (SELECT count(*) FROM pg_temp.purge_protected_schools)),
        ('rows_to_delete', (SELECT coalesce(sum(rows_del), 0) FROM pg_temp.purge_tables));
END
$plan$;

-- RUN: delete in foreign-key order, switch the four guards on again, verify. Only ever called inside PART 2's transaction.
CREATE OR REPLACE FUNCTION pg_temp.purge_run() RETURNS void LANGUAGE plpgsql AS $run$
DECLARE
    r record;
    n bigint;
    m bigint;
    bad text := '';
BEGIN
    FOR r IN SELECT t.tbl, g.tgname FROM pg_temp.purge_tables t CROSS JOIN LATERAL unnest(t.guards) AS g(tgname)
              WHERE t.rows_del > 0 AND EXISTS (SELECT 1 FROM pg_temp.purge_guard_allow a WHERE a.tbl = t.tbl AND a.trg = g.tgname)
              ORDER BY t.tbl, g.tgname LOOP
        EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I', r.tbl, r.tgname);
    END LOOP;

    FOR r IN SELECT tbl, pred, rows_del FROM pg_temp.purge_tables WHERE kind IN ('TENANT', 'CHILD', 'MIXED') ORDER BY ord, tbl LOOP
        IF r.rows_del = 0 THEN
            UPDATE pg_temp.purge_tables SET deleted = 0 WHERE tbl = r.tbl;
            CONTINUE;
        END IF;
        EXECUTE format('DELETE FROM %s t WHERE %s', r.tbl, replace(r.pred, '@@', 't'));
        GET DIAGNOSTICS n = ROW_COUNT;
        IF n <> r.rows_del THEN
            RAISE EXCEPTION 'STOP: % deleted % rows but % were counted (the data changed while the script ran). Everything is rolled back.', r.tbl, n, r.rows_del;
        END IF;
        UPDATE pg_temp.purge_tables SET deleted = n WHERE tbl = r.tbl;
    END LOOP;

    -- put every switched-off trigger back exactly as it was
    FOR r IN SELECT t.tbl, g.tgname, s.enabled FROM pg_temp.purge_tables t CROSS JOIN LATERAL unnest(t.guards) AS g(tgname)
              JOIN pg_temp.purge_trigger_state s ON s.relid = t.relid AND s.tgname = g.tgname
              WHERE t.rows_del > 0 AND EXISTS (SELECT 1 FROM pg_temp.purge_guard_allow a WHERE a.tbl = t.tbl AND a.trg = g.tgname)
              ORDER BY t.tbl, g.tgname LOOP
        EXECUTE format('ALTER TABLE %s %s TRIGGER %I', r.tbl,
                       CASE r.enabled WHEN 'A' THEN 'ENABLE ALWAYS' WHEN 'R' THEN 'ENABLE REPLICA' ELSE 'ENABLE' END, r.tgname);
    END LOOP;

    -- verification: any difference raises, and the whole transaction rolls back
    FOR r IN SELECT tbl, kind, pred, rows_total, rows_del FROM pg_temp.purge_tables ORDER BY tbl LOOP
        EXECUTE format('SELECT count(*) FROM %s', r.tbl) INTO n;
        UPDATE pg_temp.purge_tables SET rows_after = n WHERE tbl = r.tbl;
        IF n <> r.rows_total - r.rows_del THEN bad := bad || format(E'\n   %s has %s rows, expected %s', r.tbl, n, r.rows_total - r.rows_del); END IF;
        IF r.kind <> 'KEEP' THEN
            EXECUTE format('SELECT count(*) FROM %s t WHERE %s', r.tbl, replace(r.pred, '@@', 't')) INTO m;
            IF m <> 0 THEN bad := bad || format(E'\n   %s still has %s rows that should be gone', r.tbl, m); END IF;
        END IF;
    END LOOP;
    SELECT count(*) INTO n FROM public.tb_users u JOIN pg_temp.purge_protected_users p USING (user_id);
    IF n <> (SELECT v FROM pg_temp.purge_meta WHERE k = 'protected_users') THEN bad := bad || E'\n   a Super Admin user is missing'; END IF;
    SELECT count(*) INTO n FROM public.tb_user_roles ur JOIN pg_temp.purge_protected_users p USING (user_id);
    IF n <> (SELECT v FROM pg_temp.purge_meta WHERE k = 'protected_user_roles') THEN bad := bad || E'\n   a Super Admin role row changed'; END IF;
    SELECT count(*) INTO n FROM public.tb_schools s JOIN pg_temp.purge_protected_schools p USING (school_id);
    IF n <> (SELECT v FROM pg_temp.purge_meta WHERE k = 'protected_schools') THEN bad := bad || E'\n   a protected school row is missing'; END IF;
    IF EXISTS (SELECT 1 FROM pg_temp.purge_trigger_state s LEFT JOIN pg_trigger tg ON tg.tgrelid = s.relid AND tg.tgname = s.tgname
                WHERE tg.oid IS NULL OR tg.tgenabled <> s.enabled) THEN
        bad := bad || E'\n   a trigger is not in the state it had before';
    END IF;
    IF bad <> '' THEN RAISE EXCEPTION E'VERIFICATION FAILED, everything is rolled back:%', bad; END IF;
END
$run$;

-- preview wrapper: the plan with v_exec = false executes no statement that writes to a real table (it only counts, and fills the
-- temp tables); the test script proves with a full row-by-row fingerprint that nothing in the database changes
CREATE OR REPLACE FUNCTION pg_temp.purge_plan_readonly() RETURNS void LANGUAGE plpgsql AS $ro$
BEGIN
    PERFORM pg_temp.purge_plan(false);
END
$ro$;

-- entry point used by part one: plan only, nothing is deleted (read only)
CREATE OR REPLACE FUNCTION pg_temp.purge_preview() RETURNS void LANGUAGE plpgsql AS $pv$
BEGIN
    PERFORM pg_temp.purge_plan_readonly();
    DELETE FROM pg_temp.purge_status;
    INSERT INTO pg_temp.purge_status VALUES (CASE WHEN (SELECT v FROM pg_temp.purge_meta WHERE k = 'rows_to_delete') = 0
        THEN 'NOTHING TO DELETE. Nothing was changed.' ELSE 'PREVIEW ONLY. Nothing was changed. This is what PART 2 would delete.' END);
END
$pv$;

-- entry point used by part two: does nothing unless the phrase is exactly right
CREATE OR REPLACE FUNCTION pg_temp.purge_apply(p_phrase text) RETURNS void LANGUAGE plpgsql AS $ap$
BEGIN
    DELETE FROM pg_temp.purge_status;
    IF p_phrase IS DISTINCT FROM 'DELETE ALL SCHOOLS' THEN
        PERFORM pg_temp.purge_plan_readonly();
        INSERT INTO pg_temp.purge_status VALUES ('NOT RUN: the confirmation phrase in PART 2 is not set. Nothing was changed. The table shows what would be deleted.');
        RETURN;
    END IF;
    PERFORM pg_temp.purge_plan(true);
    IF (SELECT v FROM pg_temp.purge_meta WHERE k = 'rows_to_delete') = 0 THEN
        INSERT INTO pg_temp.purge_status VALUES ('NOTHING TO DELETE. Nothing was changed.');
        RETURN;
    END IF;
    PERFORM pg_temp.purge_run();
    INSERT INTO pg_temp.purge_status VALUES ('DONE: deleted inside the transaction and committed by the next statement. Remove the upload folders of the deleted school codes by hand.');
END
$ap$;

-- the one result grid both parts end with
CREATE OR REPLACE FUNCTION pg_temp.purge_report() RETURNS TABLE (section text, item text, kind text, rows_now bigint, rows_deleted bigint, rows_remaining bigint, note text)
LANGUAGE sql AS $rp$
    SELECT '1 STATUS', (SELECT status FROM pg_temp.purge_status LIMIT 1), 'database ' || current_database(), NULL::bigint, NULL::bigint, NULL::bigint,
           'protected Super Admin users kept: ' || coalesce((SELECT v FROM pg_temp.purge_meta WHERE k = 'protected_users')::text, '?')
           || '; protected schools kept: ' || coalesce((SELECT string_agg(school_id, ', ') FROM pg_temp.purge_protected_schools), '-')
    UNION ALL
    SELECT '2 SCHOOLS AFFECTED', school_id, school_code || ' / ' || school_name, NULL, NULL, NULL, status FROM pg_temp.purge_schools
    UNION ALL
    SELECT '3 TABLES', tbl, kind, rows_total, coalesce(deleted, rows_del), rows_after,
           CASE WHEN guards IS NOT NULL AND rows_del > 0 THEN 'append-only guard: ' || array_to_string(guards, ',') ELSE '' END
      FROM pg_temp.purge_tables WHERE kind <> 'KEEP'
    UNION ALL
    SELECT '4 TOTAL', 'all tables above', '', sum(rows_total), sum(coalesce(deleted, rows_del)), sum(rows_after), '' FROM pg_temp.purge_tables WHERE kind <> 'KEEP'
    UNION ALL
    SELECT '5 KEPT (never touched)', tbl, reason, rows_total, 0, rows_after, '' FROM pg_temp.purge_tables WHERE kind = 'KEEP'
    ORDER BY 1, 2 $rp$;


-- ====================================================================================================================
-- PART 1  -  PREVIEW. Read only, safe to run any time. Shows the schools affected and, per table, the rows that WOULD be deleted.
-- ====================================================================================================================
SELECT pg_temp.purge_preview();
SELECT * FROM pg_temp.purge_report();


-- ====================================================================================================================
-- PART 2  -  DELETE. One transaction. Change 'NO' to 'DELETE ALL SCHOOLS' (keep the quotes) to arm it, then run SETUP + PART 2.
-- If an error appears: run   ROLLBACK;   then read the message. Nothing is half-done: it is all one transaction.
-- ====================================================================================================================
BEGIN;
SELECT pg_temp.purge_apply('NO');
COMMIT;
SELECT * FROM pg_temp.purge_report();
