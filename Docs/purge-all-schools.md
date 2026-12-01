# Purge ALL schools (DESTRUCTIVE, manual, irreversible)

Deletes every registered school and everything that belongs to it from the SMSS PostgreSQL database. **Never part of a deploy, never run by a pipeline, never run on a database you cannot afford to lose without the backup it takes.** Written 1 Dec 2026; proven only on a scratch database (not run on any real database).

Files: `scripts/purge-all-schools.py` (the command you run) and `Docs/smss-purge-all-schools-DESTRUCTIVE-RUN-ME.sql` (the logic, one transaction; run directly it is a read-only dry run).

## Commands

Needs Python 3 and the PostgreSQL client tools (`psql`, `pg_dump`, `pg_restore`; on PATH or `--pg-bin <folder>`). The password is never an argument and is never printed: psql/pg_dump prompt for it (or use your own `PGPASSWORD` / pgpass).

```
# 1. Dry run (the default). Prints counts per table and the schools affected. Changes nothing (the transaction is READ ONLY).
python scripts/purge-all-schools.py --host <host> --port <port> --user <user> --dbname <db>

# 2. Real run. Shows the same report, asks you to TYPE the database name, takes a pg_dump backup (aborts if it fails), then deletes in one transaction.
python scripts/purge-all-schools.py --host <host> --port <port> --user <user> --dbname <db> --execute [--reset-sequences] [--allow-guard-bypass] [--backup-dir <folder>]
```

Stop the API first (the script blocks writers on the tenant tables while it runs and fails after 20 s if it cannot get the locks). Keep the backup folder (default `./purge-backups`) outside the repository: the dump holds every row, password hashes included.

| Flag | Meaning |
|---|---|
| `--execute` | Really delete. Without it nothing is ever changed. |
| `--reset-sequences` | Restart the identity sequences of tables that ended up completely empty. Off by default. |
| `--allow-guard-bypass` | **Needed on any database that has report-card or inventory-ledger data.** See "Append-only tables" below. Off by default. |
| `--backup-dir` | Where the backup goes (default `./purge-backups`). The path is printed. |

## What it deletes and what it keeps

Nothing is a hard-coded list of tenant tables; the script reads the schema each time:

| Class | How it is found | Treatment |
|---|---|---|
| TENANT | every table with a `NOT NULL school_id` column, `tb_schools` included | rows of the schools being deleted |
| CHILD | every other table with a `NOT NULL` foreign key (directly or through other CHILD tables) into a TENANT table (e.g. fee payment allocations, student guardians, notice reads) | rows that point at a deleted row |
| MIXED | seven tables that hold school rows and platform rows together: `tb_users`, `tb_user_roles`, `tb_refresh_tokens`, `tb_user_action_tokens`, `tb_password_reset_audit`, `tb_subscription_invoices_legacy`, `tb_subscription_payments_legacy` | explicit rule in the SQL file; rows with no school stay |
| KEEP | every `lut_*` table, the EF migrations history table (if the database has one), and every table with no link to a school (today: `tb_enquiries`, `tb_company_employees`, `tb_company_expenses`, `tb_company_salary_payments`, `tb_subscription_pricing`) | never touched; the counts are re-checked before commit |

**Protected, never deleted:** every user holding the role named `Super Admin`, their role rows and their refresh tokens, **and the `tb_schools` row that user belongs to plus every row of that school** (today `SUAD0000001`, "SMSS Admin": the platform's own organisation; deleting it would orphan the Super Admin). So after a run `tb_schools` holds **1 row, not 0**, and a few tables keep that school's rows (today `tb_school_whatsapp_senders`: 1). The report names them. Users with no school (none exist today) are also kept.

`mig_admission_type_map` (a one-off mapping table with a `school_id`) is treated as tenant data and emptied.

Delete order is computed from the real foreign keys (children before parents). No `TRUNCATE`, no `CASCADE`, no constraint disabled.

## Safety rules, and where each one lives

1. Dry run is the default (wrapper and SQL).
2. A real run needs `--execute` AND you typing the database name; the wrapper compares it with `current_database()`, and the SQL refuses again if `confirm_db` differs.
3. `pg_dump -Fc` first; the wrapper checks the exit code, the file size and `pg_restore --list`, and aborts otherwise. The path is printed. Nothing-to-delete takes no backup.
4. One transaction; any error rolls back everything (psql `ON_ERROR_STOP`).
5. The script **stops, listing the tables, and changes nothing** if it meets a table it cannot classify: nullable `school_id` outside the seven MIXED tables; a `lut_` table with `school_id`; a table whose only keys into a tenant table are nullable; a foreign-key cycle; a kept table that still points at a row that would be deleted.
6. Before commit it re-counts every kept table (all `lut_`, platform, history), the Super Admin users, their role rows and the protected school rows, and every trigger's enabled state. Any difference rolls back.
7. After the run it prints rows before / deleted / remaining for every tenant table, and the kept tables' counts.
8. Second run on an empty database prints `NOTHING TO DELETE`, takes no backup, changes nothing.
9. `--reset-sequences` is optional and only touches tables that are now empty.
10. No password, token or connection string is printed.

## Append-only tables (the one place rule "no disabling triggers" cannot be met)

Four tables refuse every `DELETE` through a trigger by design: `tb_inv_stock_movements`, `tb_report_audit`, `tb_report_publication_students`, `tb_report_publications`. If any of them holds rows of the schools being deleted (the demo schools have report-card audit rows), **no purge is possible without turning those triggers off.** So:

* Default: the dry run marks them `GUARD TRIGGER`, and a real run **stops before the prompt and before the backup** with the list. Nothing changes.
* `--allow-guard-bypass`: disables **only** the four named triggers (an allow-list in the SQL; any other delete trigger on a table being emptied stops the run even with the flag; never a blanket switch-off, never a foreign-key trigger), **only** on tables being emptied, **only** inside the single transaction, re-enables them to their exact earlier state before verification, and the verification fails (rolls back) if any trigger state differs. A rollback restores them too. It needs table ownership. Use it only if you accept that.

## After the run: files outside the database are NOT touched

The database rows are gone; the files stay. Delete by hand, for **each deleted school code** (the report lists them):

| Where | Folder to delete | Holds |
|---|---|---|
| Public store: `FileStorage:RootPath` (default `smss-api/smss-api/uploads`) | `<root>/<schoolCode>/` | school logo |
| Private store: `FileStorage:PrivateRootPath` (default `smss-api/smss-api/uploads-private`) | `<root>/<schoolCode>/` | student photos and documents, employee photos and documents, driver photos, homework and admission documents, ID-card and report-card images and signatures, inventory item photos |

On a server these are the folders set by `FileStorage__RootPath` / `FileStorage__PrivateRootPath`. Remove only the codes the report lists as deleted (the protected school is not listed). Also delete, once you are sure, the backup dump when you no longer need it. Nothing else outside the database is written by the API (checked: every file write goes through `LocalFileStorageService` or `InventoryFileStore`, both under those two roots).

## Tests

* `smss-api/smss-api-tests/PurgeAllSchoolsTests.cs` (run on a scratch server: `SMSS_TEST_PG`, `SMSS_TEST_TEMPLATE`; needs `psql`): seeds two schools with a row in every tenant table (`PurgeSeed.sql`), then proves dry run counts and no change, the typed-name and backup refusals, the append-only stop, the full run (every tenant table empty, `lut_`/platform/Super Admin/triggers unchanged, sequences restarted, second run `NOTHING TO DELETE`), a forced mid-run error rolling back everything, a kept-table change caught by verification, and the unknown-table guard (three shapes).
* `python scripts/purge-all-schools-smoke.py --port <scratch port> --user <user> --template <template db>`: the wrapper (dry run default, wrong typed name, failing backup, real run, second run). Refuses port 5432.
