#!/usr/bin/env python3
"""
Test of smss-api/smss-api/purge-test-schools-pgadmin.sql exactly as pgAdmin runs it: the selected text is sent as ONE batch
(psql -c, no meta-commands, no file mode). SCRATCH SERVERS ONLY (port 5432 refused).

  python scripts/purge-pgadmin-file-test.py --port 55433 --user scratch --template smss_tpl_purge

Each case clones the template, seeds two schools with a row in every tenant table (smss-api-tests/PurgeSeed.sql), runs the file.
"""
import argparse
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.normpath(os.path.join(HERE, "..", "smss-api", "smss-api", "purge-test-schools-pgadmin.sql"))
SEED = os.path.normpath(os.path.join(HERE, "..", "smss-api", "smss-api-tests", "PurgeSeed.sql"))
GUARDS = [("tb_inv_stock_movements", "trg_tb_inv_stock_movements_no_change"), ("tb_report_audit", "trg_tb_report_audit_append_only"),
          ("tb_report_publication_students", "trg_tb_rps_immutable"), ("tb_report_publications", "trg_tb_rp_guard")]

ap = argparse.ArgumentParser()
ap.add_argument("--host", default="127.0.0.1")
ap.add_argument("--port", type=int, required=True)
ap.add_argument("--user", required=True)
ap.add_argument("--template", required=True)
ap.add_argument("--pg-bin")
a = ap.parse_args()
if a.port == 5432:
    sys.exit("REFUSED: port 5432. Scratch servers only.")
tool = lambda n: os.path.join(a.pg_bin, n) if a.pg_bin else n
conn = ["-h", a.host, "-p", str(a.port), "-U", a.user]
DB = "smss_pgadmin_file_test"
text = open(FILE, encoding="utf-8").read()
assert not re.search(r"^\s*\\", text, re.M), "the file must contain no psql meta-commands"
i_setup = text.index("-- SETUP")
i_p1 = text.index("-- PART 1")
i_p2 = text.index("-- PART 2")
# the section markers sit inside comment bars; cut at the bar line before each marker
bar = lambda i: text.rindex("-- ====", 0, i)
SETUP = text[bar(i_setup):bar(i_p1)]
PART1 = text[bar(i_p1):bar(i_p2)]
PART2 = text[bar(i_p2):]
ARMED = PART2.replace("purge_apply('NO')", "purge_apply('DELETE ALL SCHOOLS')")
assert ARMED != PART2
failures = []


def sh(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)


def sql(q, db=DB):
    r = sh([tool("psql"), *conn, "-X", "-d", db, "-At", "-c", q])
    assert r.returncode == 0, r.stderr
    return r.stdout.strip()


def batch(t):
    """What pgAdmin does on F5: the whole selected text, as one query string."""
    r = sh([tool("psql"), *conn, "-X", "-d", DB, "-v", "ON_ERROR_STOP=1", "-c", t])
    return r.returncode, r.stdout + r.stderr


def fresh():
    sh([tool("dropdb"), *conn, "--if-exists", DB])
    assert sh([tool("createdb"), *conn, "-T", a.template, DB]).returncode == 0
    assert sh([tool("psql"), *conn, "-X", "-d", DB, "-q", "-v", "ON_ERROR_STOP=1", "-f", SEED]).returncode == 0
    assert sql("select public.zz_purge_seed(array['APS261013001','GHS261103002'])") == ""


def fp():
    q = sql("select string_agg(format('select %L as t, count(*)::text || '':'' || md5(coalesce(string_agg(x::text, '','' order by x::text), '''')) as f from public.%I x', tablename, tablename), ' union all ') from pg_tables where schemaname = 'public'")
    q += " union all select 'trigger:' || c.relname || '.' || t.tgname, t.tgenabled::text from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal"
    return sql("select string_agg(t || '=' || f, E'\\n' order by t) from (" + q + ") z")


def check(name, cond, detail=""):
    print(("PASS  " if cond else "FAIL  ") + name)
    if not cond:
        failures.append(name + "\n" + detail[-1500:])


try:
    # 1. F5 with nothing selected: the whole file runs, PART 2 is not armed -> nothing changes
    fresh(); before = fp()
    code, out = batch(text)
    check("whole file as it is: exit 0, 'NOT RUN', nothing changed", code == 0 and "NOT RUN" in out and fp() == before, out)

    # 2. SETUP + PART 1: preview
    code, out = batch(SETUP + PART1)
    check("SETUP + PART 1: shows the schools and the preview, nothing changed",
          code == 0 and "PREVIEW ONLY" in out and "GHS-RKE-2026" in out and "tb_report_audit" in out and "append-only guard" in out and fp() == before, out)
    m = re.search(r"3 TABLES\s*\|\s*public\.tb_students\s*\|\s*TENANT\s*\|\s*(\d+)\s*\|\s*(\d+)", out)
    check("preview count of tb_students equals the real count", bool(m) and m.group(1) == m.group(2) == sql("select count(*) from tb_students"), out)

    # 3. armed PART 2: real delete
    sup = sql("select md5(u::text) from tb_users u join tb_user_roles r using (user_id) join lut_roles ro using (role_id) where ro.role_name = 'Super Admin'")
    lut_before = sql("select string_agg(tablename || ':' || (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.' || quote_ident(tablename), false, true, '')))[1]::text, ',' order by tablename) from pg_tables where schemaname = 'public' and tablename like 'lut\\_%'")
    code, out = batch(SETUP + ARMED)
    check("armed PART 2: exit 0 and DONE", code == 0 and "DONE" in out, out)
    check("schools gone, only SUAD0000001 left", sql("select string_agg(school_id, ',') from tb_schools") == "SUAD0000001")
    check("tenant tables empty (students, report marks, audit, stock ledger, guardians)",
          all(sql(f"select count(*) from {t}") == "0" for t in ("tb_students", "tb_report_marks", "tb_report_audit", "tb_inv_stock_movements", "tb_report_publications", "tb_guardians")))
    check("Super Admin row unchanged", sql("select md5(u::text) from tb_users u join tb_user_roles r using (user_id) join lut_roles ro using (role_id) where ro.role_name = 'Super Admin'") == sup)
    check("lut_ tables unchanged", sql("select string_agg(tablename || ':' || (xpath('/row/c/text()', query_to_xml('select count(*) as c from public.' || quote_ident(tablename), false, true, '')))[1]::text, ',' order by tablename) from pg_tables where schemaname = 'public' and tablename like 'lut\\_%'") == lut_before)
    check("the four guard triggers are enabled again, nothing else disabled",
          all(sql(f"select tgenabled from pg_trigger where tgrelid = 'public.{t}'::regclass and tgname = '{g}'") == "O" for t, g in GUARDS)
          and sql("select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and t.tgenabled <> 'O'") == "0")
    after = fp()
    code, out = batch(SETUP + ARMED)
    check("second run: NOTHING TO DELETE, nothing changed", code == 0 and "NOTHING TO DELETE" in out and fp() == after, out)

    # 4. unknown table -> stops, nothing changed (the connection ends, so the open transaction is rolled back)
    fresh(); sql("create table public.tb_zz_nullable (id int, school_id varchar null)"); before = fp()
    code, out = batch(SETUP + ARMED)
    check("unknown tenant-looking table stops the run and names it", code != 0 and "does not know how to handle" in out and "tb_zz_nullable" in out and fp() == before, out)

    # 5. a delete trigger that is not one of the four -> stops
    fresh(); sql("create function public.zz_nop() returns trigger language plpgsql as $$ begin return old; end $$; create trigger zz_unlisted before delete on public.tb_notices for each row execute function public.zz_nop()")
    before = fp()
    code, out = batch(SETUP + ARMED)
    check("a delete trigger outside the allow-list stops the run", code != 0 and "NOT on the allow-list" in out and "zz_unlisted" in out and fp() == before, out)

    # 6. error in the middle of the delete -> everything rolled back, guards enabled again
    fresh()
    sql("create function public.zz_boom() returns trigger language plpgsql as $$ declare g int; begin select count(*) into g from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal and t.tgenabled = 'D'; raise exception 'forced test error guards_disabled=%', g; end $$; create trigger zz_boom after delete on public.tb_notices for each statement execute function public.zz_boom()")
    before = fp()
    code, out = batch(SETUP + ARMED)
    check("forced mid-run error: failed, exactly 4 guards were off at that moment, all rolled back",
          code != 0 and "forced test error guards_disabled=4" in out and fp() == before, out)
finally:
    sh([tool("dropdb"), *conn, "--if-exists", DB])

if failures:
    print("\n".join(failures)); sys.exit(1)
print("\nall checks passed")
