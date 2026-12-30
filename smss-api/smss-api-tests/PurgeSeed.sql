-- Test helper (scratch databases only): makes sure EVERY tenant table holds at least one row for each of the given schools, so the
-- purge test can prove that every table is emptied. Generic: it reads columns, foreign keys and CHECK constraints from the catalog.
-- Defaults and identity columns are left to the database; only NOT NULL columns are filled; foreign keys pick an existing parent
-- row of the same school. Rows created here are plain test data (text values start with "seed").
-- Returns the tables it could not fill, one per line ('' when everything was filled); the test fails and lists them.
CREATE OR REPLACE FUNCTION public.zz_purge_seed(p_schools text[]) RETURNS text LANGUAGE plpgsql AS $seed$
DECLARE
    t record; s text; col record; fk record; chk record;
    asg jsonb; picked jsonb; cond text; i int; pass int;
    n bigint; has_school boolean; counter int := 0; v text; failed text; progress boolean;
    errs jsonb := '{}'::jsonb; lit text; ov text; extra jsonb;
    -- values that CHECK constraints or triggers require and that cannot be guessed from the catalog; {s} = the school id literal
    overrides constant jsonb := jsonb_build_object(
        'tb_driver_duty_sessions',   'select jsonb_build_object(''tracking_token_hash'', md5({s}) || md5({s} || ''x''))',
        'tb_driver_live_location',   'select jsonb_build_object(''latitude'', 10, ''longitude'', 10)',
        'tb_guardian_merges',        'select jsonb_build_object(''survivor_id'', min(guardian_id), ''absorbed_id'', max(guardian_id)) from tb_guardians where school_id = {s}',
        'tb_inv_issues',             'select jsonb_build_object(''recipient_type'', ''STAFF'', ''employee_id'', min(employee_id)) from tb_employees where school_id = {s}',
        'tb_inv_stock_movements',    'select jsonb_build_object(''remarks'', ''seed remarks'')',
        'tb_message_deliveries',     'select jsonb_build_object(''guardian_id'', min(guardian_id)) from tb_guardians where school_id = {s}',
        'tb_promotion_batches',      'select jsonb_build_object(''source_year_id'', min(academic_year_id), ''target_year_id'', max(academic_year_id)) from tb_academic_years where school_id = {s}',
        'tb_year_copy_log',          'select jsonb_build_object(''source_year_id'', min(academic_year_id), ''target_year_id'', max(academic_year_id)) from tb_academic_years where school_id = {s}',
        'tb_report_audit',           'select jsonb_build_object(''event'', ''LOCK'', ''term_id'', min(term_id)) from tb_report_terms where school_id = {s}',
        'tb_report_publications',    'select jsonb_build_object(''scope'', ''YEAR'')',
        'tb_report_schemes',         'select jsonb_build_object(''template_key'', ''seed-key'')',
        'tb_student_documents',      'select jsonb_build_object(''status'', ''WAIVED'', ''waiver_reason'', ''seed'', ''waived_by'', (select min(user_id) from tb_users where school_id = {s}), ''waived_at'', now())',
        'tb_student_section_changes','select jsonb_build_object(''from_section_id'', min(section_id), ''to_section_id'', max(section_id)) from tb_sections where school_id = {s}',
        'tb_tax_types',              'select jsonb_build_object(''rate_percent'', 5)',
        'tb_periods',                'select jsonb_build_object(''slot_type'', ''PERIOD'', ''period_number'', 1, ''start_time'', ''09:00'', ''end_time'', ''09:45'')',
        'tb_student_assessment_marks', 'select jsonb_build_object(''is_absent'', true)',
        'tb_subscription_invoices',  'select jsonb_build_object(''gross_amount'', 100, ''discount_amount'', 0, ''net_amount'', 100, ''student_count'', 1, ''teacher_count'', 0, ''staff_count'', 0, ''staff_billed'', false, ''billable_user_count'', 1)',
        'tb_employee_salaries',      'select jsonb_build_object(''monthly_amount'', 1000)',
        'tb_salary_payments',        'select jsonb_build_object(''amount'', 1000, ''salary_amount'', 1000, ''period_month'', 1, ''period_year'', 2026, ''payment_mode'', ''Cash'')',
        'tb_school_expenses',        'select jsonb_build_object(''category_id'', min(category_id), ''category_kind'', ''EXPENSE'', ''amount'', 100, ''payment_mode'', ''Cash'') from tb_finance_categories where school_id = {s} and kind = ''EXPENSE''',
        'tb_school_incomes',         'select jsonb_build_object(''category_id'', c.category_id, ''category_kind'', ''INCOME'', ''amount'', 100, ''payment_mode'', ''Cash'') from tb_finance_categories c where c.school_id = {s} and c.kind = ''INCOME'' limit 1',
        'tb_school_finance_settings','select jsonb_build_object(''opening_cash'', 100)',
        'tb_cash_transfers',         'select jsonb_build_object(''direction'', ''CASH_TO_BANK'', ''amount'', 100)',
        'tb_transfer_certificate_copies', 'select jsonb_build_object(''kind'', ''ORIGINAL'', ''copy_no'', 0)',
        'tb_user_action_tokens',     'select jsonb_build_object(''expires_at'', now() + interval ''1 day'', ''token_hash'', md5({s}) || md5({s} || ''x''))',
        'tb_report_marks',           'select jsonb_build_object(''entry_state'', ''ENTERED'', ''marks'', 1)',
        'tb_report_subject_remarks', 'select jsonb_build_object(''remark'', ''seed remark'')',
        'tb_promotion_items',        'select jsonb_build_object(''skip_reason'', ''seed'', ''decision'', ''LEAVE'')');
BEGIN
    -- one finance category of each kind per school (an expense needs an expense category, an income an income one)
    INSERT INTO public.tb_finance_categories (school_id, kind, category_name)
    SELECT x, k, 'seed ' || k FROM unnest(p_schools) x, unnest(ARRAY['EXPENSE', 'INCOME']) k ON CONFLICT DO NOTHING;
    -- a second academic year per school (some tables need two different years)
    FOREACH s IN ARRAY p_schools LOOP
        INSERT INTO public.tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id)
        SELECT s, 'seed-2027-28', DATE '2027-04-01', DATE '2028-03-31', false, 1
         WHERE (SELECT count(*) FROM public.tb_academic_years WHERE school_id = s) < 2;
    END LOOP;
    FOR pass IN 1..12 LOOP
        progress := false;
        FOR t IN SELECT c.oid AS relid, c.relname, format('public.%I', c.relname) AS q FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = 'public' AND c.relkind = 'r' AND (c.relname LIKE 'tb\_%' OR c.relname LIKE 'mig\_%')
                    AND c.relname NOT IN ('tb_enquiries', 'tb_company_employees', 'tb_company_expenses', 'tb_company_salary_payments', 'tb_subscription_pricing', 'tb_school_deletion_log', 'tb_schools', 'tb_users', 'tb_user_roles')
                  ORDER BY c.relname
        LOOP
            has_school := EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = t.relid AND attname = 'school_id' AND NOT attisdropped);
            FOREACH s IN ARRAY (CASE WHEN has_school THEN p_schools ELSE ARRAY[NULL::text] END) LOOP
                IF has_school THEN EXECUTE format('SELECT count(*) FROM %s WHERE school_id = %L', t.q, s) INTO n;
                ELSE EXECUTE format('SELECT count(*) FROM %s', t.q) INTO n; END IF;
                CONTINUE WHEN n > 0;
                counter := counter + 1;
                asg := CASE WHEN has_school THEN jsonb_build_object('school_id', s) ELSE '{}'::jsonb END;
                -- foreign keys: NOT NULL columns only, parent row of the same school
                FOR fk IN SELECT con.oid, con.confrelid, format('public.%I', pc.relname) AS ptbl,
                                 (SELECT array_agg(a.attname ORDER BY k.o) FROM unnest(con.conkey) WITH ORDINALITY k(a_, o) JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.a_) AS ccols,
                                 (SELECT array_agg(a.attname ORDER BY k.o) FROM unnest(con.confkey) WITH ORDINALITY k(a_, o) JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.a_) AS pcols,
                                 (SELECT bool_and(a.attnotnull) FROM unnest(con.conkey) k(a_) JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.a_) AS allnn
                          FROM pg_constraint con JOIN pg_class pc ON pc.oid = con.confrelid
                          WHERE con.contype = 'f' AND con.conrelid = t.relid AND con.confrelid <> t.relid ORDER BY con.conname
                LOOP
                    CONTINUE WHEN NOT fk.allnn;
                    cond := 'true';
                    FOR i IN 1..array_length(fk.ccols, 1) LOOP
                        IF asg ? fk.ccols[i] THEN cond := cond || format(' AND p.%I::text = %L', fk.pcols[i], asg ->> fk.ccols[i]); END IF;
                    END LOOP;
                    IF has_school AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = fk.confrelid AND attname = 'school_id' AND NOT attisdropped)
                       AND NOT ('school_id' = ANY (fk.ccols)) THEN
                        cond := cond || format(' AND p.school_id = %L', s);
                    END IF;
                    EXECUTE format('SELECT to_jsonb(p) FROM %s p WHERE %s ORDER BY 1 LIMIT 1', fk.ptbl, cond) INTO picked;
                    IF picked IS NULL THEN asg := asg || '{"__missing_parent": true}'; EXIT; END IF;
                    FOR i IN 1..array_length(fk.ccols, 1) LOOP
                        asg := asg || jsonb_build_object(fk.ccols[i], picked -> fk.pcols[i]);
                    END LOOP;
                END LOOP;
                IF asg ? '__missing_parent' THEN
                    errs := errs || jsonb_build_object(t.relname || '/' || coalesce(s, ''), 'a parent table has no row yet');
                    CONTINUE;
                END IF;
                -- other NOT NULL columns without a default (a table with an override is filled by it first)
                FOR col IN SELECT a.attname, a.atttypid, a.atttypmod, ty.typname, ty.typtype
                           FROM pg_attribute a JOIN pg_type ty ON ty.oid = a.atttypid
                           WHERE a.attrelid = t.relid AND a.attnum > 0 AND NOT a.attisdropped AND a.attnotnull AND NOT a.atthasdef
                             AND a.attidentity = '' AND a.attgenerated = '' ORDER BY a.attnum
                LOOP
                    CONTINUE WHEN asg ? col.attname;
                    lit := NULL;
                    FOR chk IN SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conrelid = t.relid AND contype = 'c' LOOP
                        IF chk.d ~ ('\(' || col.attname || '\)::text = ANY') OR chk.d ~ ('\(' || col.attname || '\)::text = ''') THEN
                            lit := substring(chk.d from '''([^'']+)''');
                        ELSIF chk.d ~ ('\(' || col.attname || ' >= ') THEN lit := substring(chk.d from col.attname || ' >= (-?[0-9.]+)');
                        ELSIF chk.d ~ ('\(' || col.attname || ' > ') THEN lit := (substring(chk.d from col.attname || ' > (-?[0-9.]+)')::numeric + 1)::text;
                        END IF;
                        EXIT WHEN lit IS NOT NULL;
                    END LOOP;
                    IF lit IS NOT NULL THEN asg := asg || jsonb_build_object(col.attname, lit);
                    ELSIF col.typname IN ('varchar', 'text') THEN
                        v := 'seed' || counter || '-' || left(col.attname, 12);
                        IF col.atttypmod > 4 THEN v := left(v, col.atttypmod - 4); END IF;
                        asg := asg || jsonb_build_object(col.attname, v);
                    ELSIF col.typname = 'bpchar' THEN asg := asg || jsonb_build_object(col.attname, rpad('a', greatest(col.atttypmod - 4, 1), 'a'));
                    ELSIF col.typname IN ('int2', 'int4', 'int8', 'numeric', 'float4', 'float8') THEN asg := asg || jsonb_build_object(col.attname, counter + 1);
                    ELSIF col.typname = 'bool' THEN asg := asg || jsonb_build_object(col.attname, false);
                    ELSIF col.typname = 'date' THEN asg := asg || jsonb_build_object(col.attname, current_date + counter);
                    ELSIF col.typname IN ('timestamptz', 'timestamp') THEN asg := asg || jsonb_build_object(col.attname, now());
                    ELSIF col.typname IN ('time', 'timetz') THEN asg := asg || jsonb_build_object(col.attname, '09:00:00');
                    ELSIF col.typname IN ('jsonb', 'json') THEN asg := asg || jsonb_build_object(col.attname, '{}'::jsonb);
                    ELSIF col.typname = 'uuid' THEN asg := asg || jsonb_build_object(col.attname, gen_random_uuid());
                    ELSIF col.typname = 'bytea' THEN asg := asg || jsonb_build_object(col.attname, '\x00');
                    ELSIF col.typtype = 'e' THEN asg := asg || jsonb_build_object(col.attname, (SELECT enumlabel FROM pg_enum WHERE enumtypid = col.atttypid ORDER BY enumsortorder LIMIT 1));
                    END IF;
                END LOOP;
                BEGIN
                    IF overrides ? t.relname THEN
                        EXECUTE replace(overrides ->> t.relname, '{s}', coalesce(quote_literal(s), 'NULL')) INTO extra;
                        asg := asg || extra;
                    END IF;
                    SELECT string_agg(format('%I', k), ', ') INTO cond FROM jsonb_object_keys(asg) AS k;
                    EXECUTE format('INSERT INTO %s (%s) SELECT %s FROM jsonb_populate_record(NULL::%s, %L::jsonb)', t.q, cond, cond, t.q, asg::text);
                    progress := true;
                    errs := errs - (t.relname || '/' || coalesce(s, ''));
                EXCEPTION WHEN OTHERS THEN
                    errs := errs || jsonb_build_object(t.relname || '/' || coalesce(s, ''), SQLERRM);
                END;
            END LOOP;
        END LOOP;
        EXIT WHEN NOT progress;
    END LOOP;
    SELECT string_agg(e.k || ': ' || e.val, E'\n' ORDER BY e.k) INTO failed FROM jsonb_each_text(errs) AS e(k, val);
    RETURN coalesce(failed, '');
END
$seed$;
