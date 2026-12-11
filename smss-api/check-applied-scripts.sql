-- check-applied-scripts.sql
-- Which of the Docs/deploy-order.md scripts 31 to 40 are applied to the database you are connected to.
-- READ ONLY: one SELECT over the system catalogs. No DDL, no DML, no table of yours is read. Run it in the pgAdmin Query Tool.
-- APPLIED = every object the script creates is there. NOT APPLIED = at least one is missing (see "missing"; "found" above 0 means it is only partly there).
WITH expected (script_no, script_file, kind, obj, sub) AS (
    VALUES
    (31, 'smss-fee-receipt-snapshot-RUN-ME.sql',          'column',     'tb_fee_payments', 'receipt_snapshot'),

    (32, 'smss-late-fee-versions-RUN-ME.sql',             'table',      'tb_school_late_fee_rule_versions', NULL),
    (32, 'smss-late-fee-versions-RUN-ME.sql',             'table',      'tb_school_late_fee_rule_version_types', NULL),
    (32, 'smss-late-fee-versions-RUN-ME.sql',             'table',      'tb_school_late_fee_rule_version_audit', NULL),
    (32, 'smss-late-fee-versions-RUN-ME.sql',             'column',     'tb_fee_payment_late_fees', 'rule_version_id'),

    (33, 'smss-fin-s1-salary-payroll-RUN-ME.sql',         'table',      'tb_employee_salaries', NULL),
    (33, 'smss-fin-s1-salary-payroll-RUN-ME.sql',         'table',      'tb_salary_payments', NULL),
    (33, 'smss-fin-s1-salary-payroll-RUN-ME.sql',         'constraint', 'tb_employees', 'uq_tb_employees_school_employee'),
    (33, 'smss-fin-s1-salary-payroll-RUN-ME.sql',         'index',      'uq_tb_salary_payments_one_active_per_month', NULL),

    (34, 'smss-fin-s3-income-expense-cashbook-RUN-ME.sql','table',      'tb_finance_categories', NULL),
    (34, 'smss-fin-s3-income-expense-cashbook-RUN-ME.sql','table',      'tb_school_expenses', NULL),
    (34, 'smss-fin-s3-income-expense-cashbook-RUN-ME.sql','table',      'tb_school_incomes', NULL),
    (34, 'smss-fin-s3-income-expense-cashbook-RUN-ME.sql','table',      'tb_finance_attachments', NULL),
    (34, 'smss-fin-s3-income-expense-cashbook-RUN-ME.sql','table',      'tb_school_finance_settings', NULL),
    (34, 'smss-fin-s3-income-expense-cashbook-RUN-ME.sql','table',      'tb_cash_transfers', NULL),

    (35, 'smss-drivers-as-employees-RUN-ME.sql',          'constraint', 'tb_drivers', 'fk_tb_drivers_employee'),
    (35, 'smss-drivers-as-employees-RUN-ME.sql',          'nullable',   'tb_drivers', 'full_name'),
    (35, 'smss-drivers-as-employees-RUN-ME.sql',          'nullable',   'tb_drivers', 'mobile_number'),
    (35, 'smss-drivers-as-employees-RUN-ME.sql',          'nullable',   'tb_drivers', 'address'),

    (36, 'smss-fin-s6-refunds-RUN-ME.sql',                'table',      'tb_fee_refunds', NULL),
    (36, 'smss-fin-s6-refunds-RUN-ME.sql',                'column',     'tb_salary_payments', 'employee_name_snapshot'),
    (36, 'smss-fin-s6-refunds-RUN-ME.sql',                'column',     'tb_salary_payments', 'designation_snapshot'),

    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_fee_types', 'system_key'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'index',      'uq_tb_fee_types_school_system_key', NULL),
    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_student_fee_items', 'source'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_student_transport', 'start_date'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_student_transport', 'end_date'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_student_transport', 'fee_amount'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_student_transport', 'override_amount'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_student_transport', 'override_reason'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_student_transport', 'override_by'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_student_transport', 'override_at'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'column',     'tb_student_transport', 'changed_by'),
    (37, 'smss-transport-billing-RUN-ME.sql',             'table',      'tb_transport_billing_settings', NULL),
    (37, 'smss-transport-billing-RUN-ME.sql',             'table',      'tb_student_transport_history', NULL),
    (37, 'smss-transport-billing-RUN-ME.sql',             'table',      'tb_transport_area_fee_changes', NULL),
    (37, 'smss-transport-billing-RUN-ME.sql',             'event',      'tb_student_transport_history', 'chk_tb_student_transport_history_event'),

    (38, 'smss-feature-lock-RUN-ME.sql',                  'table',      'lut_features', NULL),
    (38, 'smss-feature-lock-RUN-ME.sql',                  'table',      'tb_school_features', NULL),
    (38, 'smss-feature-lock-RUN-ME.sql',                  'table',      'tb_school_feature_audit', NULL),
    (39, 'smss-feature-lock-modules-RUN-ME.sql',          'column',     'tb_school_features', 'is_enabled'),
    (39, 'smss-feature-lock-modules-RUN-ME.sql',          'column',     'lut_features', 'feature_area'),

    (40, 'smss-school-registration-requests-RUN-ME.sql',  'table',      'tb_school_registration_requests', NULL)
),
checked AS (
    SELECT e.*,
           CASE e.kind
               WHEN 'table'      THEN to_regclass('public.' || e.obj) IS NOT NULL
               WHEN 'index'      THEN to_regclass('public.' || e.obj) IS NOT NULL
               WHEN 'column'     THEN EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.' || e.obj) AND a.attname = e.sub AND NOT a.attisdropped)
               WHEN 'nullable'   THEN EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.' || e.obj) AND a.attname = e.sub AND NOT a.attisdropped AND NOT a.attnotnull)
               WHEN 'constraint' THEN EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid = to_regclass('public.' || e.obj) AND c.conname = e.sub)
               -- script 37's CURRENT copy: the history also allows REPRICED and BILLED
               WHEN 'event'      THEN EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid = to_regclass('public.' || e.obj) AND c.conname = e.sub
                                              AND pg_get_constraintdef(c.oid) LIKE '%REPRICED%' AND pg_get_constraintdef(c.oid) LIKE '%BILLED%')
           END AS present
    FROM expected e
)
SELECT current_database()                                                   AS database,
       script_no                                                            AS script,
       script_file                                                          AS file,
       CASE WHEN bool_and(present) THEN 'APPLIED' ELSE 'NOT APPLIED' END    AS status,
       count(*) FILTER (WHERE present) || ' of ' || count(*)                AS found,
       coalesce(string_agg(
           CASE kind WHEN 'table' THEN 'table ' || obj
                     WHEN 'index' THEN 'index ' || obj
                     WHEN 'column' THEN 'column ' || obj || '.' || sub
                     WHEN 'nullable' THEN obj || '.' || sub || ' still NOT NULL or absent'
                     WHEN 'event' THEN 'events REPRICED / BILLED in ' || sub
                     ELSE 'constraint ' || sub END,
           ', ') FILTER (WHERE NOT present), '')                            AS missing
FROM checked
GROUP BY script_no, script_file
ORDER BY script_no;
