# Backend test templates (scratch databases)

The database tests (`[DbFact]`) never touch a real database. Each test creates its own throwaway database as a copy of a **template** database on a **scratch PostgreSQL server** (a port other than 5432; the test kit refuses 5432). Two templates are needed.

| Template | Content | Used by |
|---|---|---|
| `smss_tpl` | the 14Nov project dump + every script of `Docs/deploy-order.md` section 2 (30 scripts) | every database test, except the one below (set `SMSS_TEST_TEMPLATE=smss_tpl`) |
| `smss_tpl_1a` | the same dump + only scripts 1 to 15, i.e. up to and including Stage 1a (`smss-yc-1a-RUN-ME.sql`) | `YearContinuity1bTests` (it starts from the state before the 1b script and runs that script itself); the name is fixed in the test |

Both live in the same scratch server, so one `SMSS_TEST_PG` is enough.

## Build (about two minutes)

```
scripts/build-test-templates.sh <a-folder-outside-the-repository> [port]
# e.g.  scripts/build-test-templates.sh /e/Temp/smss-pg 55440
export SMSS_TEST_PG="Host=127.0.0.1;Port=55440;Username=scratch"
export SMSS_TEST_TEMPLATE=smss_tpl
dotnet test smss-api/smss-api-tests/smss-api-tests.csproj
```

The script creates a new cluster (`initdb`, trust login for the user `scratch`, UTF8), restores `Docs/smss-db(14Nov).sql` with `--no-owner --no-privileges` into `smss_tpl_1a`, runs scripts 1 to 15 in the order of `Docs/deploy-order.md` (each with `ON_ERROR_STOP=1`; the inventory script with `--single-transaction`, as `Docs/inventory-stage1-apply.md` says), copies that database to `smss_tpl` (`CREATE DATABASE ... TEMPLATE`) and runs scripts 16 to 30. Every script is then run a second time and must change nothing. It finishes with the quick check of `deploy-order.md`.

Run it with its output sent to a file or the terminal (`> build.log 2>&1`), not through a pipe such as `| tail`: the PostgreSQL server it starts keeps the pipe open and the pipe never closes.

Stop the server when you are done: `pg_ctl -D <folder> stop -m fast`. A server that was killed has to replay its log on the next start, which can take minutes: stop it properly.

## What the templates contain, and what the tests may rely on

The dump has **four schools** (the Super Admin's platform school `SUAD0000001` and the demo schools APS, GHS and LAS). An older template that was a restore of the development database had a fifth school (`TEST261121001`) and some later data. **A test must not rely on a school, a receipt or a count that only the development database has**: it either counts what it finds or creates what it needs inside the test (the throwaway database disappears with the test). The tests changed on 2 Dec 2026 for this reason:
`GuardianFoundation3aTests` (counts the schools it sees), `YearContinuity1aTests` Import Masters (registers its own school) and `LateFee5bTests` (seeds its own old-style receipts).

## Never

- Never point `SMSS_TEST_PG` at port 5432 or at the real database (the test kit throws).
- Never put the cluster folder inside the repository.
