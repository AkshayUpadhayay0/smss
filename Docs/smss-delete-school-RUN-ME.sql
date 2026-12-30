-- Script 44: permanently delete ONE school (Super Admin). Safe to run again. Run it BEFORE the API build that has the delete screen.
-- Running this script deletes NOTHING. It only adds:
--   1. tb_school_deletion_log: who deleted which school, when, why, how many rows. It has no school_id column on purpose (it outlives the school).
--   2. An exception on the four append-only delete guards, for the ONE school being deleted inside that one transaction. Every other school stays protected.
--   3. public.smss_delete_school(school, execute, user, reason): preview (execute = false) or delete (execute = true). One statement, so all or nothing.
-- The tables of a school are read from the database catalog on every call, so a new module is covered without changing this script:
--   every non-lut table with a school_id column, plus tables without one that hang off those through NOT NULL foreign keys.
BEGIN;

CREATE TABLE IF NOT EXISTS public.tb_school_deletion_log (
    log_id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    deleted_school_id  varchar(100) NOT NULL,
    school_code        varchar(100),
    school_name        varchar(250),
    reason             varchar(500) NOT NULL,
    deleted_by_user_id bigint NOT NULL,
    deleted_at         timestamptz NOT NULL DEFAULT now(),
    rows_deleted       bigint NOT NULL,
    table_counts       jsonb NOT NULL,
    files_removed      boolean NOT NULL DEFAULT false
);

DO $guards$
DECLARE r record; def text;
BEGIN
    FOR r IN SELECT t.oid AS trg, t.tgname, c.oid::regclass AS tbl
               FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'public' AND NOT t.tgisinternal
                AND (c.relname, t.tgname) IN (('tb_inv_stock_movements', 'trg_tb_inv_stock_movements_no_change'), ('tb_report_audit', 'trg_tb_report_audit_append_only'),
                                              ('tb_report_publication_students', 'trg_tb_rps_immutable'), ('tb_report_publications', 'trg_tb_rp_guard'))
    LOOP
        def := pg_get_triggerdef(r.trg);
        CONTINUE WHEN position('smss.deleting_school' in def) > 0;
        IF position(' WHEN (' in def) > 0 THEN RAISE EXCEPTION 'Trigger % already has a WHEN clause; check it by hand.', r.tgname; END IF;
        def := replace(def, ' FOR EACH ROW ', ' FOR EACH ROW WHEN (OLD.school_id::text IS DISTINCT FROM current_setting(''smss.deleting_school'', true)) ');
        EXECUTE format('DROP TRIGGER %I ON %s', r.tgname, r.tbl);
        EXECUTE def;
    END LOOP;
END
$guards$;

CREATE OR REPLACE FUNCTION public.smss_delete_school(p_school_id text, p_execute boolean, p_user_id bigint DEFAULT NULL, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE
    s         record;
    r         record;
    f         record;
    lit       text := quote_literal(p_school_id);
    users_sql text;
    preds     text[];
    cond      text;
    blockers  text[] := '{}';
    n         bigint;
    total     bigint;
    counts    jsonb;
    changed   boolean;
    round_no  int := 0;
    new_log   bigint;
BEGIN
    IF p_execute THEN
        SET LOCAL lock_timeout = '20s';
        -- holds the school row, so nothing new can be attached to it while we work
        SELECT school_id, school_code, school_name, school_status_id INTO s FROM public.tb_schools WHERE school_id = p_school_id FOR UPDATE;
    ELSE
        SELECT school_id, school_code, school_name, school_status_id INTO s FROM public.tb_schools WHERE school_id = p_school_id;
    END IF;
    IF NOT FOUND THEN RETURN jsonb_build_object('blockers', jsonb_build_array('NOT_FOUND'), 'tables', '{}'::jsonb, 'total', 0); END IF;

    -- the rules: never the platform's own school, only an Inactive school, never one that has paid a subscription
    IF EXISTS (SELECT 1 FROM public.tb_users u JOIN public.tb_user_roles ur ON ur.user_id = u.user_id JOIN public.lut_roles ro ON ro.role_id = ur.role_id
                WHERE u.school_id = p_school_id AND ro.role_name = 'Super Admin') THEN
        blockers := blockers || 'PLATFORM'::text;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.lut_status st WHERE st.sid = s.school_status_id AND st.sname = 'Inactive' AND st.stype = 'general status') THEN
        blockers := blockers || 'NOT_INACTIVE'::text;
    END IF;
    n := 0;
    IF to_regclass('public.tb_subscription_payments') IS NOT NULL THEN
        SELECT count(*) INTO n FROM public.tb_subscription_payments WHERE school_id = p_school_id AND status = 'Active';
    END IF;
    IF n = 0 AND to_regclass('public.tb_subscription_payments_legacy') IS NOT NULL THEN
        EXECUTE 'SELECT count(*) FROM public.tb_subscription_payments_legacy WHERE school_id = $1' INTO n USING p_school_id;
    END IF;
    IF n > 0 THEN blockers := blockers || 'HAS_PAYMENTS'::text; END IF;
    IF p_execute AND cardinality(blockers) > 0 THEN
        RAISE EXCEPTION 'smss_delete_school:%', blockers[1];
    END IF;
    IF p_execute AND (p_user_id IS NULL OR btrim(coalesce(p_reason, '')) = '') THEN
        RAISE EXCEPTION 'smss_delete_school:NO_REASON';
    END IF;

    -- which rows belong to this school, table by table
    DROP TABLE IF EXISTS pg_temp.smss_del;
    CREATE TEMP TABLE smss_del (tbl text PRIMARY KEY, relid oid NOT NULL, pred text NOT NULL, cnt bigint NOT NULL DEFAULT 0, ord int) ON COMMIT DROP;
    users_sql := format('SELECT du.user_id FROM public.tb_users du WHERE du.school_id = %s', lit);

    INSERT INTO pg_temp.smss_del (tbl, relid, pred)
    SELECT format('public.%I', c.relname), c.oid, '@@.school_id = ' || lit
      FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
     WHERE ns.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relname NOT LIKE 'lut\_%'
       AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'school_id' AND a.attnum > 0 AND NOT a.attisdropped);

    -- rows tied to the school through its users (these tables have no school_id, or leave it empty)
    FOR r IN SELECT v.t, v.p FROM (VALUES
                ('tb_user_roles',           '@@.user_id IN (' || users_sql || ')'),
                ('tb_refresh_tokens',       '@@.user_id IN (' || users_sql || ')'),
                ('tb_user_action_tokens',   '(@@.school_id = ' || lit || ' OR @@.user_id IN (' || users_sql || '))'),
                ('tb_password_reset_audit', '(@@.school_id = ' || lit || ' OR @@.target_user_id IN (' || users_sql || ') OR @@.reset_by_user_id IN (' || users_sql || '))')) v(t, p)
             WHERE to_regclass('public.' || v.t) IS NOT NULL LOOP
        INSERT INTO pg_temp.smss_del (tbl, relid, pred) VALUES ('public.' || r.t, to_regclass('public.' || r.t), r.p)
            ON CONFLICT (tbl) DO UPDATE SET pred = excluded.pred;
    END LOOP;

    -- tables without school_id that hang off those through NOT NULL foreign keys (not through tb_users: that would catch platform records)
    LOOP
        changed := false;
        FOR r IN SELECT c.oid AS relid, format('public.%I', c.relname) AS q
                   FROM pg_class c JOIN pg_namespace ns ON ns.oid = c.relnamespace
                  WHERE ns.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relname NOT LIKE 'lut\_%'
                    AND NOT EXISTS (SELECT 1 FROM pg_temp.smss_del d WHERE d.relid = c.oid) LOOP
            preds := NULL;
            FOR f IN SELECT con.oid AS con_oid, con.confrelid, d.tbl AS ptbl, d.pred AS ppred
                       FROM pg_constraint con JOIN pg_temp.smss_del d ON d.relid = con.confrelid
                      WHERE con.contype = 'f' AND con.conrelid = r.relid AND d.tbl <> 'public.tb_users'
                        AND NOT EXISTS (SELECT 1 FROM unnest(con.conkey) k(ck) JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.ck WHERE NOT a.attnotnull)
                      ORDER BY con.conname LOOP
                SELECT string_agg(format('@@.%I = x%s.%I', cc.attname, f.confrelid, pc.attname), ' AND ') INTO cond
                  FROM pg_constraint con CROSS JOIN LATERAL unnest(con.conkey, con.confkey) AS k(ck, pk)
                  JOIN pg_attribute cc ON cc.attrelid = con.conrelid AND cc.attnum = k.ck
                  JOIN pg_attribute pc ON pc.attrelid = con.confrelid AND pc.attnum = k.pk
                 WHERE con.oid = f.con_oid;
                preds := array_append(preds, format('EXISTS (SELECT 1 FROM %s x%s WHERE %s AND %s)', f.ptbl, f.confrelid, cond, replace(f.ppred, '@@', 'x' || f.confrelid)));
            END LOOP;
            IF preds IS NOT NULL THEN
                INSERT INTO pg_temp.smss_del (tbl, relid, pred) VALUES (r.q, r.relid, '(' || array_to_string(preds, ' OR ') || ')');
                changed := true;
            END IF;
        END LOOP;
        EXIT WHEN NOT changed;
    END LOOP;

    FOR r IN SELECT tbl, pred FROM pg_temp.smss_del LOOP
        EXECUTE format('SELECT count(*) FROM %s t WHERE %s', r.tbl, replace(r.pred, '@@', 't')) INTO n;
        UPDATE pg_temp.smss_del SET cnt = n WHERE tbl = r.tbl;
    END LOOP;

    SELECT coalesce(jsonb_object_agg(substr(tbl, 8), cnt) FILTER (WHERE cnt > 0), '{}'::jsonb), coalesce(sum(cnt), 0) INTO counts, total FROM pg_temp.smss_del;

    IF NOT p_execute THEN
        DROP TABLE pg_temp.smss_del;
        RETURN jsonb_build_object('blockers', to_jsonb(blockers), 'schoolCode', s.school_code, 'schoolName', s.school_name, 'tables', counts, 'total', total);
    END IF;

    -- no row that stays may point at a row that goes (it would fail, or worse, be removed silently by a cascade)
    FOR f IN SELECT con.oid AS con_oid, con.conname, con.conrelid::regclass::text AS ctbl, child.pred AS cpred, p.tbl AS ptbl, p.pred AS ppred
               FROM pg_constraint con
               JOIN pg_temp.smss_del p ON p.relid = con.confrelid
               LEFT JOIN pg_temp.smss_del child ON child.relid = con.conrelid
              WHERE con.contype = 'f' AND p.cnt > 0 LOOP
        SELECT string_agg(format('c.%I = p.%I', cc.attname, pc.attname), ' AND ') INTO cond
          FROM pg_constraint con CROSS JOIN LATERAL unnest(con.conkey, con.confkey) AS k(ck, pk)
          JOIN pg_attribute cc ON cc.attrelid = con.conrelid AND cc.attnum = k.ck
          JOIN pg_attribute pc ON pc.attrelid = con.confrelid AND pc.attnum = k.pk
         WHERE con.oid = f.con_oid;
        EXECUTE format('SELECT count(*) FROM %s c WHERE EXISTS (SELECT 1 FROM %s p WHERE %s AND %s) AND NOT coalesce((%s), false)',
                       f.ctbl, f.ptbl, cond, replace(f.ppred, '@@', 'p'), coalesce(replace(f.cpred, '@@', 'c'), 'false')) INTO n;
        IF n > 0 THEN RAISE EXCEPTION 'smss_delete_school:SHARED % rows of % (%) are not part of this school but point at it', n, f.ctbl, f.conname; END IF;
    END LOOP;

    -- delete order from the real foreign keys: a table goes once every table pointing at it is done
    LOOP
        round_no := round_no + 1;
        UPDATE pg_temp.smss_del t SET ord = round_no
         WHERE t.ord IS NULL AND NOT EXISTS (SELECT 1 FROM pg_constraint con JOIN pg_temp.smss_del ch ON ch.relid = con.conrelid
                                              WHERE con.contype = 'f' AND con.confrelid = t.relid AND con.conrelid <> t.relid AND ch.ord IS NULL);
        GET DIAGNOSTICS n = ROW_COUNT;
        EXIT WHEN n = 0;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_temp.smss_del WHERE ord IS NULL) THEN RAISE EXCEPTION 'smss_delete_school:CYCLE no safe delete order'; END IF;
    -- these are found through tb_users, sometimes without a foreign key, so they go before the users do
    UPDATE pg_temp.smss_del SET ord = 0 WHERE tbl IN ('public.tb_password_reset_audit', 'public.tb_user_action_tokens');

    PERFORM set_config('smss.deleting_school', p_school_id, true);
    total := 0;
    counts := '{}'::jsonb;
    FOR r IN SELECT tbl, pred FROM pg_temp.smss_del WHERE cnt > 0 ORDER BY ord, tbl LOOP
        EXECUTE format('DELETE FROM %s t WHERE %s', r.tbl, replace(r.pred, '@@', 't'));
        GET DIAGNOSTICS n = ROW_COUNT;
        total := total + n;
        counts := counts || jsonb_build_object(substr(r.tbl, 8), n);
    END LOOP;
    PERFORM set_config('smss.deleting_school', '', true);

    -- the public "Register free" request that made this school holds the contact's personal details
    IF to_regclass('public.tb_school_registration_requests') IS NOT NULL THEN
        DELETE FROM public.tb_school_registration_requests WHERE created_school_id = p_school_id;
        GET DIAGNOSTICS n = ROW_COUNT;
        IF n > 0 THEN total := total + n; counts := counts || jsonb_build_object('tb_school_registration_requests', n); END IF;
    END IF;

    FOR r IN SELECT tbl, pred FROM pg_temp.smss_del LOOP
        EXECUTE format('SELECT count(*) FROM %s t WHERE %s', r.tbl, replace(r.pred, '@@', 't')) INTO n;
        IF n > 0 THEN RAISE EXCEPTION 'smss_delete_school:LEFT % rows left in %', n, r.tbl; END IF;
    END LOOP;
    DROP TABLE pg_temp.smss_del;

    INSERT INTO public.tb_school_deletion_log (deleted_school_id, school_code, school_name, reason, deleted_by_user_id, rows_deleted, table_counts)
    VALUES (s.school_id, s.school_code, s.school_name, btrim(p_reason), p_user_id, total, counts)
    RETURNING log_id INTO new_log;

    RETURN jsonb_build_object('blockers', '[]'::jsonb, 'schoolCode', s.school_code, 'schoolName', s.school_name, 'tables', counts, 'total', total, 'logId', new_log);
END
$fn$;

COMMIT;
