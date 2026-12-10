#!/usr/bin/env python3
"""
SMSS: delete ALL registered schools and everything that belongs to them.   *** DESTRUCTIVE, IRREVERSIBLE ***

Manual only. Not part of the deploy sequence. Never call this from a pipeline.
Full explanation and the exact commands: Docs/purge-all-schools.md
The tables are discovered by the SQL file, including tb_school_features and tb_school_feature_audit (script 38).

  Dry run (the default; only prints, changes nothing):
      python scripts/purge-all-schools.py --host <host> --port <port> --user <user> --dbname <db>

  Real run (asks you to type the database name, takes a pg_dump backup first, aborts if the backup fails):
      python scripts/purge-all-schools.py --host <host> --port <port> --user <user> --dbname <db> --execute

The password is never taken on the command line and never printed. Give it to psql/pg_dump the usual way
(they prompt for it; or PGPASSWORD / pgpass in your own shell). This script prints no connection string.
Standard library only; needs psql, pg_dump and pg_restore (PostgreSQL client tools) on PATH or under --pg-bin.
"""
import argparse
import datetime
import glob
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SQL_FILE = os.path.normpath(os.path.join(HERE, "..", "Docs", "smss-purge-all-schools-DESTRUCTIVE-RUN-ME.sql"))
NOTHING = "NOTHING TO DELETE"


def find_tool(name, pg_bin):
    exe = name + (".exe" if os.name == "nt" else "")
    if pg_bin:
        p = os.path.join(pg_bin, exe)
        if os.path.isfile(p):
            return p
    found = shutil.which(name)
    if found:
        return found
    for pattern in (r"C:\Program Files\PostgreSQL\*\bin", "/usr/lib/postgresql/*/bin", "/usr/local/pgsql/bin"):
        for d in sorted(glob.glob(pattern), reverse=True):
            p = os.path.join(d, exe)
            if os.path.isfile(p):
                return p
    sys.exit(f"ERROR: {name} not found. Install the PostgreSQL client tools or pass --pg-bin <folder>.")


def conn_args(a):
    args = []
    if a.host:
        args += ["-h", a.host]
    if a.port:
        args += ["-p", str(a.port)]
    if a.user:
        args += ["-U", a.user]
    return args


def run_sql(psql, a, execute, confirm_db="", backup_file=""):
    """Run the purge SQL, echo its output as it arrives, return (exit code, full text)."""
    cmd = [psql, *conn_args(a), "-d", a.dbname, "-X", "-v", "ON_ERROR_STOP=1",
           "-v", f"execute={'on' if execute else 'off'}",
           "-v", f"reset_seq={'on' if a.reset_sequences else 'off'}",
           "-v", f"guard_bypass={'on' if a.allow_guard_bypass else 'off'}",
           "-v", f"confirm_db={confirm_db}", "-v", f"backup_file={backup_file}",
           "-f", SQL_FILE]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    lines = []
    for line in p.stdout:
        sys.stdout.write(line)
        lines.append(line)
    p.wait()
    return p.returncode, "".join(lines)


def main():
    ap = argparse.ArgumentParser(description="Delete ALL schools and their data (dry run unless --execute).")
    ap.add_argument("--host")
    ap.add_argument("--port", type=int)
    ap.add_argument("--user")
    ap.add_argument("--dbname", required=True)
    ap.add_argument("--execute", action="store_true", help="really delete (otherwise: dry run)")
    ap.add_argument("--reset-sequences", action="store_true", help="restart the identity sequences of the emptied tables")
    ap.add_argument("--allow-guard-bypass", action="store_true",
                    help="DANGEROUS: disable only the append-only guard triggers of tables being emptied, inside the transaction")
    ap.add_argument("--backup-dir", default="purge-backups", help="where the pg_dump backup is written (default ./purge-backups)")
    ap.add_argument("--pg-bin", help="folder holding psql, pg_dump, pg_restore")
    a = ap.parse_args()

    psql = find_tool("psql", a.pg_bin)
    pg_dump = find_tool("pg_dump", a.pg_bin)
    pg_restore = find_tool("pg_restore", a.pg_bin)
    if not os.path.isfile(SQL_FILE):
        sys.exit("ERROR: " + SQL_FILE + " not found.")

    # who are we really connected to? (never print the connection string, only the database name)
    r = subprocess.run([psql, *conn_args(a), "-d", a.dbname, "-X", "-At", "-c", "select current_database()"],
                       capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit("ERROR: cannot connect to the database (check host, port, user and password). Nothing was changed.")
    connected = r.stdout.strip()

    print(f"Connected to database '{connected}' (host {a.host or 'default'}, port {a.port or 'default'}).")
    print("Step 1: dry run (changes nothing).\n")
    code, text = run_sql(psql, a, execute=False)
    if code != 0:
        sys.exit(f"\nThe dry run failed (psql exit {code}). Nothing was changed.")
    if NOTHING in text:
        print("\nNothing to delete. No backup was taken. Nothing was changed.")
        return 0
    if not a.execute:
        print("\nThat was a DRY RUN. Nothing was changed. Add --execute to delete for real.")
        return 0

    print("\n" + "!" * 78)
    print(f"  This will PERMANENTLY DELETE every school above from database '{connected}'.")
    print("  Files outside the database are not touched (see Docs/purge-all-schools.md).")
    print("!" * 78)
    try:
        typed = input(f"Type the database name ('{connected}') to continue, anything else cancels: ").strip()
    except EOFError:
        typed = ""
    if typed != connected:
        print("Typed name does not match the connected database. REFUSED. Nothing was changed.")
        return 2

    os.makedirs(a.backup_dir, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = os.path.abspath(os.path.join(a.backup_dir, f"smss-before-purge-all-schools-{connected}-{stamp}.dump"))
    print("\nStep 2: backup (pg_dump -Fc).")
    d = subprocess.run([pg_dump, *conn_args(a), "-Fc", "-f", backup, a.dbname])
    ok = d.returncode == 0 and os.path.isfile(backup) and os.path.getsize(backup) > 0
    if ok:
        ok = subprocess.run([pg_restore, "--list", backup], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    if not ok:
        print("BACKUP FAILED. ABORTED. Nothing was changed.")
        return 1
    print(f"Backup written: {backup}")
    print("(It contains every row of the database, password hashes included: keep it private, outside the repository.)")

    print("\nStep 3: delete, in ONE transaction.\n")
    code, _ = run_sql(psql, a, execute=True, confirm_db=typed, backup_file=backup)
    if code != 0:
        print(f"\nFAILED (psql exit {code}). The transaction was rolled back: nothing was deleted. The backup is at {backup}")
        return 1
    print(f"\nDone. Backup: {backup}")
    print("Now remove the school upload folders by hand: see Docs/purge-all-schools.md.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
