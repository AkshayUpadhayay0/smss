#!/bin/bash
# Builds the two TEST TEMPLATE databases the backend database tests clone from, on a SCRATCH PostgreSQL cluster (never the real database):
#   smss_tpl_1a  the 14Nov project dump + the deploy-order scripts 1 to 15 (up to and including Stage 1a)   -> needed by YearContinuity1bTests
#   smss_tpl     the same + scripts 16 to 40 (every script of Docs/deploy-order.md section 2)               -> what every other database test uses
# The order is the one in Docs/deploy-order.md; each script runs with ON_ERROR_STOP=1 and is then run a second time (it must say ALREADY MIGRATED / change nothing).
# Usage:   scripts/build-test-templates.sh <cluster-data-dir> [port]       (default port 55440; the folder is created if it does not exist, and must be OUTSIDE the repository)
# Needs:   PostgreSQL 18 binaries (initdb, pg_ctl, psql, pg_restore) in PGBIN (default: C:/Program Files/PostgreSQL/18/bin), bash (Git Bash on Windows).
# Then:    export SMSS_TEST_PG="Host=127.0.0.1;Port=<port>;Username=scratch"  SMSS_TEST_TEMPLATE=smss_tpl   and run the tests.  Details: Docs/test-templates.md
set -u
DATA="${1:?usage: build-test-templates.sh <cluster-data-dir> [port]}"
PORT="${2:-55440}"
PGBIN="${PGBIN:-C:/Program Files/PostgreSQL/18/bin}"
HERE="$(cd "$(dirname "$0")" && pwd)"
DOCS="$HERE/../Docs"
DUMP="$DOCS/smss-db(14Nov).sql"
win() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else echo "$1"; fi; }
say() { echo "[$(date +%H:%M:%S)] $*"; }
P() { "$PGBIN/psql" -h 127.0.0.1 -p "$PORT" -U scratch "$@"; }

# the 40 scripts of Docs/deploy-order.md section 2, in order (the 15th is Stage 1a)
SCRIPTS=(
 smss-fee-tax-types-RUN-ME.sql smss-fee-concession-at-payment-RUN-ME.sql smss-fee-effective-from-RUN-ME.sql smss-fee-line-removal-log-RUN-ME.sql
 smss-inventory-stage1.sql smss-push-notifications.sql smss-partner-schools.sql
 smss-acad-s1-years-RUN-ME.sql smss-acad-s2-offerings-RUN-ME.sql smss-acad-s3-subjects-RUN-ME.sql smss-acad-s4-schedules-RUN-ME.sql
 smss-acad-s5-class-teachers-RUN-ME.sql smss-acad-s6-timetables-RUN-ME.sql smss-acad-s7-year-copy-RUN-ME.sql
 smss-yc-1a-RUN-ME.sql
 smss-yc-1b-RUN-ME.sql smss-st-2a-RUN-ME.sql smss-st-2b-RUN-ME.sql smss-st-2c-RUN-ME.sql smss-st-2d-RUN-ME.sql
 smss-st-3a-RUN-ME.sql smss-st-3d-RUN-ME.sql smss-st-4b1-RUN-ME.sql smss-st-4b4-RUN-ME.sql smss-st-5a1-RUN-ME.sql smss-st-6a-RUN-ME.sql
 smss-st-8a-RUN-ME.sql smss-st-8b-RUN-ME.sql smss-st-8b2-RUN-ME.sql smss-st-8c-RUN-ME.sql
 smss-fee-receipt-snapshot-RUN-ME.sql smss-late-fee-versions-RUN-ME.sql
 smss-fin-s1-salary-payroll-RUN-ME.sql smss-fin-s3-income-expense-cashbook-RUN-ME.sql
 smss-drivers-as-employees-RUN-ME.sql smss-fin-s6-refunds-RUN-ME.sql smss-transport-billing-RUN-ME.sql
 smss-feature-lock-RUN-ME.sql smss-feature-lock-modules-RUN-ME.sql
 smss-school-registration-requests-RUN-ME.sql
)
[ "${#SCRIPTS[@]}" -eq 40 ] || { say "script list is not 40 long"; exit 1; }
[ -f "$DUMP" ] || { say "missing $DUMP"; exit 1; }
case "$(cd "$(dirname "$DATA")" 2>/dev/null && pwd)/$(basename "$DATA")" in "$(cd "$HERE/.." && pwd)"/*) say "the cluster folder must be outside the repository"; exit 1;; esac

run_script() { # <db> <file> <extra psql args...>
  local db="$1" f="$2"; shift 2
  P -d "$db" -v ON_ERROR_STOP=1 "$@" -f "$(win "$DOCS/$f")" >/dev/null 2>"$DATA.err" || { say "FAILED: $f"; cat "$DATA.err"; exit 2; }
}
apply() { # <db> <from 1-based> <to>
  local db="$1" from="$2" to="$3" i f extra
  for ((i = from; i <= to; i++)); do
    f="${SCRIPTS[$((i - 1))]}"; extra=""
    [ "$f" = "smss-inventory-stage1.sql" ] && extra="--single-transaction"   # as Docs/inventory-stage1-apply.md says
    say "  script $i: $f"
    run_script "$db" "$f" $extra
  done
  for ((i = from; i <= to; i++)); do   # a second run must change nothing
    f="${SCRIPTS[$((i - 1))]}"
    [ "$f" = "smss-inventory-stage1.sql" ] && continue
    run_script "$db" "$f"
  done
}

if [ ! -f "$DATA/PG_VERSION" ]; then
  say "initdb $DATA"
  "$PGBIN/initdb" -D "$(win "$DATA")" -U scratch -A trust -E UTF8 >/dev/null || exit 1
fi
if ! P -d postgres -Atc "select 1" >/dev/null 2>&1; then
  say "starting the cluster on port $PORT"
  "$PGBIN/pg_ctl" -D "$(win "$DATA")" -o "-p $PORT" -l "$(win "$DATA").log" -w start >/dev/null || exit 1
fi
[ "$(P -d postgres -Atc "select count(*) from pg_database where datname in ('smss_tpl','smss_tpl_1a')")" = "0" ] || { say "smss_tpl / smss_tpl_1a already exist in this cluster; use a new folder"; exit 1; }

say "smss_tpl_1a: restore the 14Nov dump, then scripts 1 to 15"
P -d postgres -c 'create database smss_tpl_1a' >/dev/null || exit 1
"$PGBIN/pg_restore" -h 127.0.0.1 -p "$PORT" -U scratch -d smss_tpl_1a --no-owner --no-privileges "$(win "$DUMP")" >/dev/null 2>&1   # warnings about roles are expected
apply smss_tpl_1a 1 15

say "smss_tpl: a copy of smss_tpl_1a, then scripts 16 to 40"
P -d postgres -c 'create database smss_tpl template smss_tpl_1a' >/dev/null || exit 1
apply smss_tpl 16 40

say "check"
P -d smss_tpl -Atc "select to_regclass('public.tb_message_deliveries') is not null and to_regclass('public.tb_promotion_corrections') is not null and to_regclass('public.tb_year_copy_log') is not null and to_regclass('public.tb_tax_types') is not null and to_regclass('public.tb_inv_items') is not null and to_regclass('public.tb_user_devices') is not null and to_regclass('public.tb_school_features') is not null and to_regclass('public.tb_school_registration_requests') is not null" | grep -q t || { say "the quick check of Docs/deploy-order.md failed"; exit 3; }
say "READY: smss_tpl and smss_tpl_1a on port $PORT (cluster $DATA)"
say "  export SMSS_TEST_PG=\"Host=127.0.0.1;Port=$PORT;Username=scratch\"   SMSS_TEST_TEMPLATE=smss_tpl"
