-- ============================================================================================================
-- SMSS: DELETE ALL REGISTERED SCHOOLS AND EVERYTHING THAT BELONGS TO THEM.        *** DESTRUCTIVE, IRREVERSIBLE ***
-- Manual only. NOT part of the deploy sequence. Never run by a pipeline. See Docs/purge-all-schools.md.
--
-- Do not run this file directly for a real run. Use  scripts/purge-all-schools.py  : it asks you to type the database
-- name, takes the pg_dump backup first and aborts if the backup fails, then calls this file.
-- Run directly (psql -f), it is a DRY RUN: it only reports and rolls back (the transaction is READ ONLY).
--
-- psql variables (all optional; the defaults are the safe ones):
--   execute=on          really delete. Needs confirm_db = the connected database name AND a non-empty backup_file.
--   confirm_db=<name>   the database name the person typed. Must equal current_database() or the run is refused.
--   backup_file=<path>  path of the pg_dump backup just taken (recorded in the output, not opened here).
--   reset_seq=on        restart the identity sequences of the tables that ended up completely empty.
--   guard_bypass=on     DANGEROUS, see the note below. Off by default.
--
-- HOW IT DECIDES WHAT TO DELETE (nothing is a hard-coded list of tenant tables; all of it is read from the catalog):
--   KEEP     every lut_ table, the EF migrations history table (if there is one), and every table with no link to a school.
--   TENANT   every table with a NOT NULL school_id column (tb_schools included): rows of the schools being deleted.
--            (tb_school_features and tb_school_feature_audit of the feature lock, script 38, are of this kind; lut_features is kept.)
--   CHILD    every other table that has a NOT NULL foreign key (directly or through other CHILD tables) into a TENANT table:
--            rows that point at a row being deleted.
--   MIXED    seven tables can hold school rows and platform rows together (tb_users, tb_user_roles, tb_refresh_tokens,
--            tb_user_action_tokens, tb_password_reset_audit, tb_subscription_invoices_legacy, tb_subscription_payments_legacy).
--            Each has an explicit rule at the top of the plan block (rows with no school stay).
--   Protected: every user that holds the "Super Admin" role (found by role NAME) is never deleted, and neither is the
--   school row such a user belongs to (the platform's own organisation, e.g. SUAD0000001) or any row of that school.
--   FAIL (nothing changes): a table with a NULLABLE school_id that is not one of the seven MIXED tables; a lut_ table with
--   school_id; a table with only NULLABLE keys into a tenant table; a foreign-key cycle; a kept table that still points at a
--   row that would be deleted. Each is listed by name.
--   Delete order: children before parents, computed from the real foreign keys (Kahn). No TRUNCATE, no CASCADE.
--
-- THE ONE EXCEPTION TO "NO TRIGGERS DISABLED":  four tables (tb_inv_stock_movements, tb_report_audit,
--   tb_report_publication_students, tb_report_publications) carry append-only guard triggers that refuse every DELETE. While
--   such a table holds rows to delete, the run STOPS and lists them. guard_bypass=on (wrapper flag --allow-guard-bypass)
--   disables ONLY those four named triggers (allow-list purge_guard_allow; no blanket trigger switch-off, never a foreign-key trigger), ONLY on tables being emptied, ONLY inside this transaction, and
--   re-enables them before the verification step; a rollback restores them too. Off unless you ask for it.
-- ============================================================================================================
\set ON_ERROR_STOP on
\if :{?execute} \else \set execute off \endif
\if :{?reset_seq} \else \set reset_seq off \endif
\if :{?guard_bypass} \else \set guard_bypass off \endif
\if :{?confirm_db} \else \set confirm_db '' \endif
\if :{?backup_file} \else \set backup_file '' \endif
\set QUIET on
\pset footer off
\pset null '-'

BEGIN;
SET LOCAL client_min_messages = warning;
SET LOCAL lock_timeout = '20s';
SET LOCAL statement_timeout = '30min';
SELECT set_config('smss.execute', :'execute', true),
       set_config('smss.reset_seq', :'reset_seq', true),
       set_config('smss.guard_bypass', :'guard_bypass', true),
       set_config('smss.confirm_db', :'confirm_db', true),
       set_config('smss.backup_file', :'backup_file', true) \gset

CREATE TEMP TABLE purge_protected_schools (school_id varchar PRIMARY KEY);
CREATE TEMP TABLE purge_protected_users (user_id bigint PRIMARY KEY);
CREATE TEMP TABLE purge_meta (k text PRIMARY KEY, v bigint);
CREATE TEMP TABLE purge_unknown (tbl text, why text);
CREATE TEMP TABLE purge_schools (school_id varchar, school_code varchar, school_name varchar, status text);
-- the ONLY triggers the bypass may ever disable (table, trigger). Anything else with a delete trigger stops the run, bypass or not.
CREATE TEMP TABLE purge_guard_allow (tbl text, trg name);
INSERT INTO purge_guard_allow VALUES
    ('public.tb_inv_stock_movements',       'trg_tb_inv_stock_movements_no_change'),
    ('public.tb_report_audit',              'trg_tb_report_audit_append_only'),
    ('public.tb_report_publication_students','trg_tb_rps_immutable'),
    ('public.tb_report_publications',       'trg_tb_rp_guard');
CREATE TEMP TABLE purge_trigger_state (relid oid, tgname name, enabled "char");
CREATE TEMP TABLE purge_tables (
    tbl text PRIMARY KEY, relid oid NOT NULL, kind text NOT NULL, pred text, reason text,
    rows_total bigint, rows_del bigint, ord int, deleted bigint, rows_after bigint, guards name[], seqs_reset int NOT NULL DEFAULT 0);

-- join condition of one foreign key between two aliases, and whether every referencing column is NOT NULL
CREATE FUNCTION pg_temp.purge_fkcond(p_con oid, p_child text, p_parent text) RETURNS text LANGUAGE sql AS $f$
    SELECT string_agg(format('%s.%I = %s.%I', p_child, cc.attname, p_parent, pc.attname), ' AND ' ORDER BY k.ord)
    FROM pg_constraint con
    CROSS JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS k(ck, pk, ord)
    JOIN pg_attribute cc ON cc.attrelid = con.conrelid AND cc.attnum = k.ck
    JOIN pg_attribute pc ON pc.attrelid = con.confrelid AND pc.attnum = k.pk
    WHERE con.oid = p_con $f$;
CREATE FUNCTION pg_temp.purge_fk_allnotnull(p_con oid) RETURNS boolean LANGUAGE sql AS $f$
    SELECT bool_and(cc.attnotnull)
    FROM pg_constraint con
    CROSS JOIN LATERAL unnest(con.conkey) AS k(ck)
    JOIN pg_attribute cc ON cc.attrelid = con.conrelid AND cc.attnum = k.ck
    WHERE con.oid = p_con $f$;

-- From here on a dry run cannot write to any real table (temp tables stay writable). A real run keeps read-write.
\if :execute
\else
SET transaction_read_only = on;
\endif

-- ------------------------------------------------------------------------------------------------------------
-- PLAN: classify every table, count, pre-check, order. Changes nothing.
-- ------------------------------------------------------------------------------------------------------------
DO $plan$
DECLARE
    v_exec    boolean := current_setting('smss.execute') = 'on';
    v_bypass  boolean := current_setting('smss.guard_bypass') = 'on';
    sa_role   bigint;
    n         bigint;
    r         record;
    f         record;
    x         record;
    has_school boolean; school_nn boolean;
    changed   boolean;
    pass_strict    boolean;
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
    IF v_exec THEN
        IF current_setting('smss.confirm_db') IS DISTINCT FROM current_database() THEN
            RAISE EXCEPTION 'REFUSED: the typed database name does not match the connected database. Nothing was changed.';
        END IF;
        IF btrim(current_setting('smss.backup_file')) = '' THEN
            RAISE EXCEPTION 'REFUSED: a real run needs the path of the backup just taken (use scripts/purge-all-schools.py). Nothing was changed.';
        END IF;
    END IF;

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
        SELECT true, a.attnotnull INTO has_school, school_nn FROM pg_attribute a
         WHERE a.attrelid = r.relid AND a.attname = 'school_id' AND a.attnum > 0 AND NOT a.attisdropped;
        has_school := coalesce(has_school, false);
        reg_pred := CASE r.relname
            WHEN 'tb_users'                 THEN u_pred
            WHEN 'tb_user_roles'            THEN '@@.user_id IN (' || du || ')'
            WHEN 'tb_refresh_tokens'        THEN '@@.user_id IN (' || du || ')'
            WHEN 'tb_user_action_tokens'    THEN '(@@.user_id IN (' || du || ') OR (@@.school_id IS NOT NULL AND ' || s_pred || '))'
            WHEN 'tb_subscription_invoices_legacy'  THEN '(@@.school_id IS NOT NULL AND ' || s_pred || ')'
            WHEN 'tb_subscription_payments_legacy'  THEN '(@@.school_id IS NOT NULL AND ' || s_pred || ')'
            WHEN 'tb_password_reset_audit'  THEN '(@@.target_user_id IN (' || du || ') OR @@.reset_by_user_id IN (' || du || ') OR (@@.school_id IS NOT NULL AND ' || s_pred || '))'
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

    -- pass 2: tables without school_id that hang off a tenant table through NOT NULL foreign keys (pass_strict first, then relaxed)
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

    -- pre-check: no row that stays may point at a row that goes (a foreign-key violation, or a silent cascade, otherwise)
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

    -- delete-blocking guard triggers on tables being emptied
    UPDATE pg_temp.purge_tables t SET guards = (
        SELECT array_agg(tg.tgname ORDER BY tg.tgname) FROM pg_trigger tg
         WHERE tg.tgrelid = t.relid AND NOT tg.tgisinternal AND tg.tgenabled <> 'D'
           AND (tg.tgtype & 1) = 1 AND (tg.tgtype & 2) = 2 AND (tg.tgtype & 8) = 8)
     WHERE t.kind IN ('TENANT', 'CHILD', 'MIXED');
    INSERT INTO pg_temp.purge_trigger_state
        SELECT tg.tgrelid, tg.tgname, tg.tgenabled FROM pg_trigger tg JOIN pg_temp.purge_tables t ON t.relid = tg.tgrelid WHERE NOT tg.tgisinternal;

    INSERT INTO pg_temp.purge_schools
        SELECT s.school_id, s.school_code, s.school_name, (SELECT st.sname FROM public.lut_status st WHERE st.sid = s.school_status_id)
          FROM public.tb_schools s WHERE s.school_id NOT IN (SELECT school_id FROM pg_temp.purge_protected_schools);

    INSERT INTO pg_temp.purge_meta VALUES
        ('protected_users', (SELECT count(*) FROM pg_temp.purge_protected_users)),
        ('protected_user_roles', (SELECT count(*) FROM public.tb_user_roles r JOIN pg_temp.purge_protected_users p USING (user_id))),
        ('protected_schools', (SELECT count(*) FROM pg_temp.purge_protected_schools)),
        ('rows_to_delete', (SELECT coalesce(sum(rows_del), 0) FROM pg_temp.purge_tables));

    IF v_exec AND v_bypass THEN
        SELECT string_agg(E'
   ' || t.tbl || ' trigger ' || g.tgname, '' ORDER BY t.tbl, g.tgname) INTO list
          FROM pg_temp.purge_tables t CROSS JOIN LATERAL unnest(t.guards) AS g(tgname)
         WHERE t.rows_del > 0 AND NOT EXISTS (SELECT 1 FROM pg_temp.purge_guard_allow a WHERE a.tbl = t.tbl AND a.trg = g.tgname);
        IF list IS NOT NULL THEN
            RAISE EXCEPTION E'STOP: these delete triggers are NOT on the bypass allow-list, so the bypass will not touch them (nothing was changed):%', list;
        END IF;
    END IF;

    IF v_exec AND (SELECT v FROM pg_temp.purge_meta WHERE k = 'rows_to_delete') > 0 AND NOT v_bypass
       AND EXISTS (SELECT 1 FROM pg_temp.purge_tables WHERE rows_del > 0 AND guards IS NOT NULL) THEN
        SELECT string_agg(E'\n   ' || tbl || ' (' || rows_del || ' rows) trigger ' || array_to_string(guards, ', '), '' ORDER BY tbl) INTO list
          FROM pg_temp.purge_tables WHERE rows_del > 0 AND guards IS NOT NULL;
        RAISE EXCEPTION E'STOP: these tables hold rows to delete and have a delete trigger that normally refuses (append-only guard):%\nNothing was changed. Rerun with guard_bypass=on (wrapper: --allow-guard-bypass) only if you accept disabling exactly these triggers inside the transaction.', list;
    END IF;
END
$plan$;

SELECT (v = 0) AS nothing FROM pg_temp.purge_meta WHERE k = 'rows_to_delete' \gset

-- ------------------------------------------------------------------------------------------------------------
-- RUN (real run only, and only when there is something to delete): delete, restart sequences, verify. One transaction.
-- ------------------------------------------------------------------------------------------------------------
\if :execute
\if :nothing
\else
DO $run$
DECLARE
    r       record;
    n       bigint;
    m       bigint;
    seqs    int;
    s       text;
    bad     text := '';
    v_bypass boolean := current_setting('smss.guard_bypass') = 'on';
    v_reset  boolean := current_setting('smss.reset_seq') = 'on';
BEGIN
    IF v_bypass THEN
        FOR r IN SELECT t.tbl, g.tgname FROM pg_temp.purge_tables t CROSS JOIN LATERAL unnest(t.guards) AS g(tgname)
                  WHERE t.rows_del > 0 AND EXISTS (SELECT 1 FROM pg_temp.purge_guard_allow a WHERE a.tbl = t.tbl AND a.trg = g.tgname)
                  ORDER BY t.tbl, g.tgname LOOP
            EXECUTE format('ALTER TABLE %s DISABLE TRIGGER %I', r.tbl, r.tgname);
        END LOOP;
    END IF;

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

    -- put every trigger back exactly as it was
    IF v_bypass THEN
        FOR r IN SELECT t.tbl, g.tgname, s.enabled FROM pg_temp.purge_tables t CROSS JOIN LATERAL unnest(t.guards) AS g(tgname)
                  JOIN pg_temp.purge_trigger_state s ON s.relid = t.relid AND s.tgname = g.tgname
                  WHERE t.rows_del > 0 AND EXISTS (SELECT 1 FROM pg_temp.purge_guard_allow a WHERE a.tbl = t.tbl AND a.trg = g.tgname)
                  ORDER BY t.tbl, g.tgname LOOP
            EXECUTE format('ALTER TABLE %s %s TRIGGER %I', r.tbl,
                           CASE r.enabled WHEN 'A' THEN 'ENABLE ALWAYS' WHEN 'R' THEN 'ENABLE REPLICA' ELSE 'ENABLE' END, r.tgname);
        END LOOP;
    END IF;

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
    SELECT count(*) INTO n FROM public.tb_user_roles r JOIN pg_temp.purge_protected_users p USING (user_id);
    IF n <> (SELECT v FROM pg_temp.purge_meta WHERE k = 'protected_user_roles') THEN bad := bad || E'\n   a Super Admin role row changed'; END IF;
    SELECT count(*) INTO n FROM public.tb_schools s JOIN pg_temp.purge_protected_schools p USING (school_id);
    IF n <> (SELECT v FROM pg_temp.purge_meta WHERE k = 'protected_schools') THEN bad := bad || E'\n   a protected school row is missing'; END IF;
    IF EXISTS (SELECT 1 FROM pg_temp.purge_trigger_state s LEFT JOIN pg_trigger tg ON tg.tgrelid = s.relid AND tg.tgname = s.tgname
                WHERE tg.oid IS NULL OR tg.tgenabled <> s.enabled) THEN
        bad := bad || E'\n   a trigger is not in the state it had before';
    END IF;
    IF bad <> '' THEN RAISE EXCEPTION E'VERIFICATION FAILED, everything is rolled back:%', bad; END IF;

    -- optional: restart identity sequences, only of tables that are now completely empty
    IF v_reset THEN
        FOR r IN SELECT tbl, relid FROM pg_temp.purge_tables WHERE kind IN ('TENANT', 'CHILD') AND rows_del > 0 AND rows_after = 0 ORDER BY tbl LOOP
            seqs := 0;
            FOR s IN SELECT pg_get_serial_sequence(r.tbl, a.attname) FROM pg_attribute a
                      WHERE a.attrelid = r.relid AND a.attnum > 0 AND NOT a.attisdropped AND pg_get_serial_sequence(r.tbl, a.attname) IS NOT NULL LOOP
                EXECUTE format('ALTER SEQUENCE %s RESTART', s);
                seqs := seqs + 1;
            END LOOP;
            UPDATE pg_temp.purge_tables SET seqs_reset = seqs WHERE tbl = r.tbl;
        END LOOP;
    END IF;
END
$run$;
\endif
\endif

-- ------------------------------------------------------------------------------------------------------------
-- REPORT
-- ------------------------------------------------------------------------------------------------------------
\set QUIET off
\echo
\echo ==================================================================================================
\if :execute
\echo  SMSS PURGE ALL SCHOOLS - REAL RUN
\else
\echo  SMSS PURGE ALL SCHOOLS - DRY RUN (the transaction is READ ONLY and is rolled back: nothing is changed)
\endif
\echo ==================================================================================================
SELECT 'database' AS item, current_database() AS value
UNION ALL SELECT 'protected Super Admin users (kept)', v::text FROM pg_temp.purge_meta WHERE k = 'protected_users'
UNION ALL SELECT 'protected schools (kept: they host a Super Admin)', coalesce(string_agg(school_id, ', ' ORDER BY school_id), '-') FROM pg_temp.purge_protected_schools
UNION ALL SELECT 'backup file (from the wrapper)', nullif(:'backup_file', '')
UNION ALL SELECT 'guard bypass', :'guard_bypass'
UNION ALL SELECT 'reset sequences', :'reset_seq';

\if :nothing
\echo
\echo NOTHING TO DELETE
\echo (no school outside the protected ones exists and no tenant row is left. Nothing was changed.)
\else
\echo
\if :execute
\echo --- SCHOOLS DELETED (remove their upload folders by hand, by school code: see Docs/purge-all-schools.md) ---
\else
\echo --- SCHOOLS THAT WOULD BE DELETED (their upload folders, by school code, must be removed by hand afterwards) ---
\endif
SELECT school_id, school_code, school_name, status FROM pg_temp.purge_schools ORDER BY school_id;
\echo
\if :execute
\echo --- PER TABLE: deleted, and rows remaining (tenant tables should show 0, except rows of a protected school) ---
SELECT tbl AS "table", kind, rows_total AS before, coalesce(deleted, rows_del) AS deleted, rows_after AS remaining,
       CASE WHEN seqs_reset > 0 THEN 'sequence restarted' ELSE '' END AS note
FROM pg_temp.purge_tables WHERE kind <> 'KEEP' ORDER BY tbl;
\else
\echo --- PER TABLE: rows that WOULD be deleted (delete order is by table within the real foreign-key order) ---
SELECT tbl AS "table", kind, rows_total AS rows_now, rows_del AS would_delete, rows_after AS would_remain,
       CASE WHEN guards IS NOT NULL AND rows_del > 0 THEN 'GUARD TRIGGER: ' || array_to_string(guards, ',') ELSE '' END AS note
FROM pg_temp.purge_tables WHERE kind <> 'KEEP' ORDER BY ord, tbl;
\endif
SELECT 'TOTAL rows' AS "table", '' AS kind, sum(rows_total) AS before, sum(coalesce(deleted, rows_del)) AS deleted, sum(rows_after) AS remaining
FROM pg_temp.purge_tables WHERE kind <> 'KEEP';
\endif

\echo
\echo --- KEPT TABLES (never touched; the counts are checked before commit) ---
SELECT tbl AS "table", rows_total AS rows, reason FROM pg_temp.purge_tables WHERE kind = 'KEEP' ORDER BY (tbl LIKE 'public.lut\_%'), tbl;
\echo
\echo Kept inside the mixed account tables: the Super Admin users (and their role rows and tokens), and any user with no school.
\echo
\if :execute
\if :nothing
ROLLBACK;
\echo NOTHING WAS CHANGED.
\else
COMMIT;
\echo COMMITTED. The database rows are gone. Files outside the database are NOT touched: see Docs/purge-all-schools.md.
\endif
\else
ROLLBACK;
\echo DRY RUN ONLY. Nothing was changed. To delete for real use scripts/purge-all-schools.py --execute
\endif
