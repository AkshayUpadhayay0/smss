# Backend test databases (scratch only)

Database tests never touch a real database. Each `[DbFact]` test clones a **template** on a scratch PostgreSQL server (never port 5432).

## Build

```
scripts/build-test-templates.sh <cluster-folder-outside-repo> <server-sql-folder> [port]
# e.g. scripts/build-test-templates.sh /e/Temp/smss-pg /e/05_Smss/DB 55440
```

It prints the `SMSS_*` variables to export, then run `dotnet test smss-api/smss-api-tests/smss-api-tests.csproj`. Run the script again before each full run (some tests write into their database). Stop the server with `pg_ctl -D <folder> stop -m fast`. Do not pipe the script's output (`| tail`): the server keeps the pipe open.

| Database | Content |
|---|---|
| `smss_tpl` | server create script + master data inserts + temp-password script + scripts 41, 42, 43 (each twice) |
| `smss_scratch_inv` | copy of `smss_tpl` |
| `smss_alert` | stand-in tables + script 41 (claim tests) |
| `smss_model` | schema generated from the EF model + script 41's alert log (query tests) |

## Not in `Docs/` and needed

| File | Where from | Without it |
|---|---|---|
| `create_table_query_smss_plain.sql` (170 tables), `insert_query_master_data.sql` | `E:\05_Smss\DB` (server build source); worth adding to `Docs/` | nothing builds |
| `smss-db(14Nov).sql` (old baseline dump, demo schools) | never in git, not found on this machine; whoever took the 14 Nov backup | no demo data; `YearContinuity1bTests` can't run (`smss_tpl_1a`) |

The purge script and other SQL the tests read were restored from git history (commit `0b85630`).

## Baseline (26 Dec 2026)

**A. Server-source template (the official one):** 2766 passed, 775 failed of 3541. Measured before the test fixes of 26 Dec and before `smss_model` came from the EF model. The failures are almost all one cause: the tests expect demo schools, students and users, and master data has none. A demo seed script (or the old dump) is needed to clear them.

**B. Same harness with a demo-data template** (derived from an old local backup, not reproducible by the script): last full run 3534 passed, 12 failed, 1 skipped of 3547. All 12 were then fixed or explained and rerun. No full run has been done since those fixes. Expected to still fail:

| Test | Cause |
|---|---|
| `YearContinuity1bTests.The_migration_refuses_a_concession...` | `smss_tpl_1a` needs the 14 Nov dump |
| `DriversAsEmployeesTests.A_driver_migrated_by_script_35...` | demo driver `LAS001DR001` (one-word name, already an employee) makes script 35 refuse |

Date-bound: the test world is academic year 2026-27. `FeeEffectiveFromTests.MovingEffectiveFromLater...` needs two monthly dues left in the year, so it fails from about 10 Feb 2027.

## Never

- Never point `SMSS_TEST_PG` at port 5432 or a real database.
- Never put the cluster folder inside the repository.
