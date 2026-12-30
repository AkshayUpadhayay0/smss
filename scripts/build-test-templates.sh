#!/bin/bash
# Builds the backend TEST databases on a SCRATCH PostgreSQL cluster (never a real database), from the SAME SOURCE AS A FRESH SERVER DATABASE:
# the create script (schema, 170 tables) and the master data inserts (lut_* only), then the migrations written since that script was dumped.
#   smss_tpl            the template every [DbFact] test clones
#   smss_scratch_inv    the inventory smoke tests (they refuse a name not starting with smss_scratch)
#   smss_alert, smss_model   the notice and query tests; they WRITE into these, so they are rebuilt on every run of this script
# Usage:   scripts/build-test-templates.sh <cluster-data-dir> <server-sql-dir> [port]     (default port 55440; the cluster folder must be OUTSIDE the repository)
#          <server-sql-dir> holds create_table_query_smss_plain.sql and insert_query_master_data.sql (not in the repository; see Docs/test-templates.md)
# Run it again before each full test run. Details and the known baseline: Docs/test-templates.md
set -u
DATA="${1:?usage: build-test-templates.sh <cluster-data-dir> <server-sql-dir> [port]}"
SRC="${2:?usage: build-test-templates.sh <cluster-data-dir> <server-sql-dir> [port]}"
PORT="${3:-55440}"
[ "$PORT" != "5432" ] || { echo "never on port 5432"; exit 1; }
PGBIN="${PGBIN:-C:/Program Files/PostgreSQL/18/bin}"
HERE="$(cd "$(dirname "$0")" && pwd)"
DOCS="$HERE/../Docs"
win() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else echo "$1"; fi; }
say() { echo "[$(date +%H:%M:%S)] $*"; }
P() { "$PGBIN/psql" -h 127.0.0.1 -p "$PORT" -U scratch "$@"; }

# written after the create script was dumped (11 Dec 2026), in order
MIGRATIONS=(smss-users-temp-password-RUN-ME.sql smss-parent-alerts-b-RUN-ME.sql smss-parent-alerts-c-RUN-ME.sql smss-push-parents-RUN-ME.sql smss-delete-school-RUN-ME.sql smss-student-bus-RUN-ME.sql smss-vehicle-costs-RUN-ME.sql)
CREATE="$SRC/create_table_query_smss_plain.sql"; INSERTS="$SRC/insert_query_master_data.sql"
for f in "$CREATE" "$INSERTS"; do [ -f "$f" ] || { say "missing $f"; exit 1; }; done
case "$(cd "$(dirname "$DATA")" 2>/dev/null && pwd)/$(basename "$DATA")" in "$(cd "$HERE/.." && pwd)"/*) say "the cluster folder must be outside the repository"; exit 1;; esac

if [ ! -f "$DATA/PG_VERSION" ]; then
  say "initdb $DATA"
  "$PGBIN/initdb" -D "$(win "$DATA")" -U scratch -A trust -E UTF8 >/dev/null || exit 1
fi
if ! P -d postgres -Atc "select 1" >/dev/null 2>&1; then
  say "starting the cluster on port $PORT"
  "$PGBIN/pg_ctl" -D "$(win "$DATA")" -o "-p $PORT -h 127.0.0.1" -l "$(win "$DATA").log" -w start >/dev/null || exit 1
fi

run() { # <db> <file>
  P -d "$1" -v ON_ERROR_STOP=1 -q -f "$(win "$2")" >/dev/null 2>"$DATA.err" || { say "FAILED: $2"; cat "$DATA.err"; exit 2; }
}
fresh() { "$PGBIN/dropdb" -h 127.0.0.1 -p "$PORT" -U scratch --if-exists --force "$1"; P -d postgres -q -c "create database $1 ${2:-}" || exit 1; }

say "smss_tpl: create script, master data, ${#MIGRATIONS[@]} migrations (each twice: the second run must succeed)"
fresh smss_tpl
run smss_tpl "$CREATE"; run smss_tpl "$INSERTS"
for m in "${MIGRATIONS[@]}"; do run smss_tpl "$DOCS/$m"; run smss_tpl "$DOCS/$m"; done

say "smss_scratch_inv, smss_alert, smss_model"
fresh smss_scratch_inv "template smss_tpl"
# the claim tests (ParentAlertsBTests) expect a STAND-IN schema, not the real one: the few tables script 41 points at, with a key only, then script 41
fresh smss_alert
P -d smss_alert -q -v ON_ERROR_STOP=1 -c "create table tb_schools (school_id varchar(100) primary key); create table tb_students (student_id varchar(20) primary key);
  create table tb_guardians (guardian_id bigint primary key); create table tb_message_deliveries (delivery_id bigint primary key);
  create table tb_school_notification_settings (school_id varchar(100) primary key)" >/dev/null || { say "FAILED: claim-test schema"; exit 2; }
run smss_alert "$DOCS/smss-parent-alerts-b-RUN-ME.sql"
say "smss_model: the schema of the EF model (what the query tests expect), plus script 41's unique key"
fresh smss_model
# built from a copy outside the repository, so an API running from Visual Studio is never built over
rm -rf "$DATA.src"; mkdir -p "$DATA.src"
tar -C "$HERE/.." --exclude=bin --exclude=obj -cf - smss-api | tar -C "$DATA.src" -xf - || exit 2
SMSS_WRITE_MODEL_SQL="$(win "$DATA.src")\\model.sql" dotnet test "$(win "$DATA.src/smss-api/smss-api-tests/smss-api-tests.csproj")" \
  --filter FullyQualifiedName~ModelSchemaScript >"$DATA.err" 2>&1 || { say "FAILED: EF model script"; tail -20 "$DATA.err"; exit 2; }
run smss_model "$DATA.src/model.sql"
# the model has the alert log but not its unique key: script 41 makes the table only when it is missing
P -d smss_model -q -v ON_ERROR_STOP=1 -c "drop table tb_parent_alert_log" >/dev/null || { say "FAILED: alert log"; exit 2; }
run smss_model "$DOCS/smss-parent-alerts-b-RUN-ME.sql"
# one "Active" status up front: on an empty table two test classes running together each add their own, and a query then picks the other one
P -d smss_model -q -v ON_ERROR_STOP=1 -c "insert into lut_status (sname, stype, isactive) values ('Active', 'general status', true)" >/dev/null || { say "FAILED: model status"; exit 2; }
rm -rf "$DATA.src"

C="Host=127.0.0.1;Port=$PORT;Username=scratch"
say "READY. Then:"
echo "  export SMSS_TEST_PG=\"$C\" SMSS_TEST_TEMPLATE=smss_tpl"
echo "  export SMSS_INV_TEST_CONN=\"$C;Database=smss_scratch_inv\" SMSS_ALERT_TEST_CONN=\"$C;Database=smss_alert\" SMSS_ALERT_MODEL_CONN=\"$C;Database=smss_model\""
