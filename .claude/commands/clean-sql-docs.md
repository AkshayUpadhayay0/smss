---
description: Review SQL scripts in the docs folder one by one and delete the ones already applied
argument-hint: [docs folder, default ./docs]
allowed-tools: Read, Glob, Grep, Bash(ls:*), Bash(git status:*), Bash(git log:*), Bash(mkdir:*), Bash(mv:*), Bash(rm:*), Bash(psql:*)
---

You are cleaning up the SQL scripts in the docs folder of the SMSS project (PostgreSQL, multi-tenant School Management SaaS).
Many one-off scripts (ALTER TABLE, CREATE TABLE, INSERT master data, fixes) were already run and are only clutter now.
Your job is to find out, file by file, which ones are already applied, and remove only those.

Folder to clean: $ARGUMENTS (if empty, use `./docs`).

## Step 1 - Inventory
1. List every `*.sql` file in the folder (recursive). Show the count, sorted by name/date.
2. Run `git status` and tell me if the working tree is dirty. Do not continue if the folder has uncommitted changes I have not acknowledged.

## Step 2 - Find the source of truth
Decide how "already applied" will be proven, in this order:
1. The master fresh-database create script (the full table script, about 170 tables) and the master data insert scripts. If a script's changes are already contained in them, it is applied.
2. If I give you a connection (ask me ONCE, e.g. a psql connection string or env var name), use the live database with READ-ONLY queries only (`information_schema`, `pg_indexes`, `pg_proc`, `SELECT count(*)` / `EXISTS` checks). Never run INSERT/UPDATE/DELETE/DDL and never print passwords.
3. Git history (`git log -- <file>`) is only supporting evidence, never proof by itself.

Tell me which master scripts you identified and wait for my correction only if you are genuinely unsure which they are.

## Step 3 - Check files ONE BY ONE
For each file, read it fully, then classify every statement:
- `CREATE TABLE` -> table exists with the same columns in the source of truth
- `ALTER TABLE ... ADD COLUMN / ALTER COLUMN / ADD CONSTRAINT` -> column/type/constraint already present
- `CREATE INDEX / VIEW / FUNCTION` -> object already present
- `INSERT` master/lookup data -> rows already present (lut_* tables, roles, statuses, etc.)
- `UPDATE` / `DELETE` data-fix scripts -> cannot be proven from schema; mark UNSURE unless the live DB clearly shows the result
- `DROP` -> the object is already gone

Give each file one verdict:
- APPLIED - every statement is proven applied (state the evidence in one line)
- PARTIAL / NOT APPLIED - something is missing (name it)
- UNSURE - cannot be proven

Print one short line per file as you go: `filename -> VERDICT - evidence`.

## Step 4 - Never delete these
- The master create script and master data scripts themselves
- Any file that is PARTIAL, NOT APPLIED or UNSURE
- Any file referenced from a README, deployment doc or another script
- Anything that is not `.sql`

## Step 5 - Delete
1. Show a final table: file, verdict, evidence. List the APPLIED files separately.
2. Ask me ONE confirmation: "Delete these N applied files?" Do not delete before I say yes.
3. After my yes:
   - If the folder is in a git repo with a clean tree: `rm` the files (recoverable from git).
   - Otherwise: move them into `<folder>/_applied_sql_trash/` instead of deleting, and tell me I can remove that folder myself.
4. Finish with: number deleted, number kept, and the list of UNSURE files that need my decision.

Rules: be conservative. When in doubt, keep the file. Do not edit any SQL file, and do not touch the database except read-only checks.
