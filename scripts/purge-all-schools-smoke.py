#!/usr/bin/env python3
"""
Smoke test of scripts/purge-all-schools.py (the wrapper: flags, typed name, backup, abort rules). SCRATCH SERVERS ONLY.

  python scripts/purge-all-schools-smoke.py --host 127.0.0.1 --port 55433 --user scratch --template smss_tpl_purge

It clones the template into a throwaway database for each case and drops it afterwards. Port 5432 is refused.
The SQL itself (counts, rollback, guard, verification) is covered by smss-api/smss-api-tests/PurgeAllSchoolsTests.cs.
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
WRAPPER = os.path.join(HERE, "purge-all-schools.py")
SEED = os.path.normpath(os.path.join(HERE, "..", "smss-api", "smss-api-tests", "PurgeSeed.sql"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, required=True)
    ap.add_argument("--user", required=True)
    ap.add_argument("--template", required=True)
    ap.add_argument("--pg-bin")
    a = ap.parse_args()
    if a.port == 5432:
        sys.exit("REFUSED: port 5432. This smoke test only runs against a scratch server.")
    conn = ["-h", a.host, "-p", str(a.port), "-U", a.user]
    tool = lambda n: os.path.join(a.pg_bin, n) if a.pg_bin else n
    db = "smss_purge_smoke"
    failures = []

    def sh(cmd, **kw):
        return subprocess.run(cmd, capture_output=True, text=True, **kw)

    def fresh():
        sh([tool("dropdb"), *conn, "--if-exists", db])
        assert sh([tool("createdb"), *conn, "-T", a.template, db]).returncode == 0
        assert sh([tool("psql"), *conn, "-d", db, "-q", "-v", "ON_ERROR_STOP=1", "-f", SEED]).returncode == 0
        r = sh([tool("psql"), *conn, "-d", db, "-At", "-c", "select public.zz_purge_seed(array['APS261013001','GHS261103002'])"])
        assert r.returncode == 0 and r.stdout.strip() == "", r.stdout + r.stderr

    def rows(sql):
        return sh([tool("psql"), *conn, "-d", db, "-At", "-c", sql]).stdout.strip()

    def wrapper(extra, stdin=""):
        cmd = [sys.executable, WRAPPER, "--host", a.host, "--port", str(a.port), "--user", a.user, "--dbname", db]
        if a.pg_bin:
            cmd += ["--pg-bin", a.pg_bin]
        return sh(cmd + extra, input=stdin)

    def check(name, cond, detail=""):
        print(("PASS  " if cond else "FAIL  ") + name)
        if not cond:
            failures.append(name + "\n" + detail)

    tmp = tempfile.mkdtemp(prefix="purge-smoke-")
    try:
        # 1. no flag = dry run: nothing changes, no backup written
        fresh()
        before = rows("select count(*) from tb_students")
        r = wrapper(["--backup-dir", tmp])
        check("dry run exits 0 and says DRY RUN", r.returncode == 0 and "DRY RUN" in r.stdout, r.stdout + r.stderr)
        check("dry run changes nothing", rows("select count(*) from tb_students") == before)
        check("dry run takes no backup", os.listdir(tmp) == [])

        # 2. typed name wrong -> refused, nothing deleted, no backup
        r = wrapper(["--execute", "--allow-guard-bypass", "--backup-dir", tmp], stdin="not_the_name\n")
        check("wrong typed name is refused", r.returncode == 2 and "REFUSED" in r.stdout, r.stdout + r.stderr)
        check("wrong name: nothing deleted, no backup", rows("select count(*) from tb_students") == before and os.listdir(tmp) == [])

        # 3. backup fails -> abort, nothing deleted (a pg_dump stand-in that always fails: findstr with no arguments exits non-zero)
        fake = tempfile.mkdtemp(prefix="purge-smoke-bin-")
        failing = shutil.which("findstr") if os.name == "nt" else shutil.which("false")
        shutil.copy(failing, os.path.join(fake, "pg_dump" + (".exe" if os.name == "nt" else "")))
        # find_tool prefers --pg-bin, so pg_dump comes from the fake folder; psql and pg_restore are found on PATH
        if a.pg_bin:
            os.environ["PATH"] = a.pg_bin + os.pathsep + os.environ["PATH"]
        cmd = [sys.executable, WRAPPER, "--host", a.host, "--port", str(a.port), "--user", a.user, "--dbname", db,
               "--execute", "--allow-guard-bypass", "--backup-dir", tmp]
        env = dict(os.environ)
        r = sh(cmd + ["--pg-bin", fake], input=db + "\n", env=env)
        check("failed backup aborts the run", r.returncode == 1 and "BACKUP FAILED" in r.stdout, r.stdout + r.stderr)
        check("failed backup: nothing deleted", rows("select count(*) from tb_students") == before)
        shutil.rmtree(fake, ignore_errors=True)

        # 4. everything correct -> backup file exists, schools gone, second run says nothing to delete and takes no new backup
        r = wrapper(["--execute", "--allow-guard-bypass", "--reset-sequences", "--backup-dir", tmp], stdin=db + "\n")
        dumps = [f for f in os.listdir(tmp) if f.endswith(".dump")]
        check("real run exits 0, prints COMMITTED and the backup path", r.returncode == 0 and "COMMITTED" in r.stdout and "Backup written" in r.stdout, r.stdout + r.stderr)
        check("one backup file written", len(dumps) == 1 and os.path.getsize(os.path.join(tmp, dumps[0])) > 0)
        check("schools are gone (only the Super Admin's school remains)", rows("select string_agg(school_id, ',') from tb_schools") == "SUAD0000001")
        r = wrapper(["--execute", "--backup-dir", tmp], stdin=db + "\n")
        check("second run: NOTHING TO DELETE, no new backup", r.returncode == 0 and "NOTHING TO DELETE" in r.stdout
              and len([f for f in os.listdir(tmp) if f.endswith(".dump")]) == 1, r.stdout + r.stderr)
        text = r.stdout
        check("output contains no password or connection string", "password=" not in text.lower() and "postgresql://" not in text and "PGPASSWORD" not in text)
    finally:
        sh([tool("dropdb"), *conn, "--if-exists", db])
        shutil.rmtree(tmp, ignore_errors=True)
    if failures:
        print("\n".join(failures))
        sys.exit(1)
    print("\nall wrapper checks passed")


if __name__ == "__main__":
    main()
