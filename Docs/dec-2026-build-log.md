# Build log: late Nov to 9 Dec 2026 (purge, isolation audit, year-scoped masters, access hardening, late-fee versions, receipt snapshot, school finance, drivers as employees)

Status: all work is local on branch 05_Dec (earlier work was on 24_nov, 30_nov, then 02_Dec; 30_nov was merged into main). origin/main was already pushed with the OLD secrets still in history; the history rewrite has NOT been applied to the real repository. Nothing in this log has been pushed except what was already on main. Real database: cleaned of test schools (only SMSS Admin SUAD0000001 remains) plus new test school data entered by the owner.

## Test baselines (scratch databases; run the backend suite with 4 parallel threads to avoid connection timeouts)
Backend 3049 passed / 0 failed. Web 2026. Mobile 246. Test templates are built by scripts/build-test-templates.sh (Docs/test-templates.md); the inventory smoke tests need SMSS_INV_TEST_CONN.

## Real-database purge of test schools
- scripts/purge-all-schools.py (psql wrapper) and Docs/smss-purge-all-schools-DESTRUCTIVE-RUN-ME.sql; plain pgAdmin version purge-test-schools-pgadmin.sql (two parts: preview, then delete with a typed phrase). Keeps SUAD0000001, the Super Admin user, all lut_ tables, platform tables. Bypass of ONLY the four named append-only guard triggers (tb_inv_stock_movements, tb_report_audit, tb_report_publication_students, tb_report_publications), re-enabled before the check, never DISABLE TRIGGER ALL. Uploaded files on disk are not deleted by SQL.

## Super Admin isolation audit (fixes in 1272f7a / ac323e9)
Platform school SUAD0000001 cannot be edited, deactivated or have its logo changed (403). The ten system role codes cannot be renamed. lut_status name/type read-only after create, core Active/Inactive rows cannot be deactivated. Toggling a school's status no longer changes its login's status (school status alone gates login; reactivation never touches the login). An employee keeps an existing gender or blood group even if later deactivated. Register requires Active board/type/level. Register response sends Cache-Control: no-store. Transfer certificates already freeze the school header in their snapshot. School edit form warns that name/address/GSTIN changes affect reprinted receipts (until the receipt snapshot, script 31).

## Year-scoped masters (Docs/year-scoped-masters-design.md)
- Classes and sections stay school-level masters; per-year layer is offerings, subject mapping, class teachers, schedules, timetables, fee structures, report schemes (already existed). Screens now follow the global viewing year with empty states and a "copy from previous year" action (existing year-copy wizard; report schemes ticked by default, fee structures and calendar unticked, calendar dates shifted).
- Registration asks for the current academic year (startYear, optional dates default 1 Apr to 31 Mar); name generated "YYYY-YY" (or "YYYY" inside one calendar year); created as current in the SAME transaction as the school; warning if today is outside the year. Year names are validated on create and edit.
- academicYearId is required (400) on setup routes (ClassSubjects, Timetables, Timetable/class, ClassTeacher/check, Timetable/lookups, teacher timetable read by School Admin). Self-service "my" routes keep the server current year.
- Add class/section/Import Masters offer the row in the viewed year; blocked in a closed year. Fee-structure create/edit/activate/deactivate blocked in a closed year. Academic Setup asks before discarding unsaved ticks on year change.
- Student/guardian screens: current year if enrolled, otherwise latest enrolled year, with a banner when it is not the school's current year. School profile counts students enrolled in the viewed year, classes/sections offered in it, employees all active. Homework and class-test lists follow the viewing year. Money collected stays by payment date ("by payment date" labels); "Received this month (<year> fees)" is year-based.
- Promotion has an optional "Carry transport assignment" tick (off by default).
- Transport areas, vehicles and drivers have no year; only the student's assignment is per year.

## Student search and access hardening
- GET api/Student/search (School Admin, Principal): scope LIVE / LEFT / PROMOTION_OUTCOME, results ranked exact admission number, name prefix, contains; max 20; shared student picker (overlay not clipped) replaced typed Student id boxes on Promotion correction, Record/Correct leaving, Change section, Issue certificate.
- Access restriction (e8b5800): student records, fee types, fee structures limited to School Admin, Principal, Accountant; Store Keeper and Admission Staff no longer read full student profiles; Admission Staff keep fee preview. Attendance/leave id probing closed (e462d01). Admission Staff application list has a Year column and "All years".

## Late-fee rule versions (script 32)
Rule versions with an effective-from date; each installment uses the version in force on its due date; fee-type ticks versioned with the rule; existing rule becomes version 1 from the beginning of time; delete only a version still in the future; back-dating not earlier than the oldest open year and never into a closed year, with a preview of installments affected; Accountant reads history; late fees already charged never change.

## Receipt snapshot (script 31)
The whole receipt is saved with the payment (school details, student, class, year, each line's due date, installment amount, paid-to-date, late fee, names), so reprints are byte-identical after later payments or edits; only the void status is read live.

## School finance (design: Docs/school-finance-design.md)
Decisions: salary is a fixed monthly amount with revision history (effective-from); visible to School Admin and Accountant only; only School Admin revises salaries; an Accountant cannot mark paid or void their own salary payment; no expense approval in v1; Principal sees summary totals only and the salary total, total expense and net show "—" when fewer than 3 salary payments are in the period; financial year April-March fixed, academic-year view also available; no bank accounts in v1, cash book has an opening balance and cash-to-bank deposit/withdrawal entries; ledger is a read-only combined query over fee payments (tax and late fee as separate lines), salary, expenses, other income and refunds, no copied table; voiding an entry dated in an earlier month needs School Admin plus a reason (also for fee receipts); no period lock; per-school expense/income categories created at registration (and lazily for existing schools); bulk mark-paid; CSV for reports, Transactions, Cash Book, Payroll; salary slips printed from the browser from a snapshot of name and designation.
Scripts: 33 salary and payroll; 34 expenses, other income, categories, cash book (school registration fails without 34); 35 drivers as employees; 36 refunds table plus salary-payment name/designation snapshot (with backfill from current values only where missing).
Refunds (Stage 6): own money-out entry linked to a payment; School Admin only, reason required, never above payment total minus active refunds, dues and allocations unchanged, a payment with an active refund cannot be voided, a voided payment cannot be refunded, refund not dated before its payment, nothing to refund on a zero-paid payment; Accountant can read refunds and the Transactions lines. Dashboards' expense tiles count refunds as money out. The Accountant can no longer void a fee receipt dated in an earlier month (403).
Dashboards: the School Admin dashboard now has real Expenses this month/session tiles (salary on its own line) and Net this month; the chart's green bar is fee receipts only, other income is in Net.

## Drivers as employees (Docs/drivers-as-employees-design.md, script 35)
A driver is an employee (Non-Teaching, protected designation exactly "Driver") plus the driver-specific details (licence, vehicle, areas); each existing driver's id becomes their employee id so logins and the mobile app keep working. Salary on Add Driver; drivers appear in All Employees and Payroll; one login per person; staff billing counts drivers where staff billing is on; drivers see staff notices and can apply for leave through the API (no screen yet). Script 35 refuses to run until each existing driver's first name, last name, date of birth and joining date are typed into its marked block at the top (never invents defaults); a driver who is already an employee makes it stop and list them.

## Script order on the real database (pg_dump first, run in pgAdmin, second run must say ALREADY MIGRATED)
31 receipt snapshot, 32 late-fee versions, 33 salary/payroll, 34 expenses/income/cash book, 35 drivers as employees, 36 refunds. Deploy API and web together. Back up the private file store together with the database (expense bills). Keep sensitive-data logging and PostgreSQL "Include Error Detail" off in production.

## Open items
- Real-database state of scripts 31-36 must be confirmed (33 and 34 appear applied; 35 stopped safely asking for driver names/dates; 36 not applied).
- No screen has been clicked through end to end in a browser or on a device by the owner except Payroll, the School Admin dashboard, Drivers and Employees pages.
- Four secrets (JWT key, setup key, Gmail app password, database password) must be rotated before the history rewrite and force-push; the push plan (Docs/push-plan.md) must be refreshed for the current branches before the rewrite.
- Later ideas: staff viewing their own salary slip, voucher print pages, per-school financial-year start month, Parent leave application, homework attachments for parents.

## 9 Dec 2026: transport fee billing, T1 + T2
Script 37 (`Docs/smss-transport-billing-RUN-ME.sql`), protected Transport fee type, assignment columns, `SyncAsync` bills an Active transport assignment as a TRANSPORT item. Design and decisions: `Docs/transport-fee-billing-design.md`. Student without transport: items and dues byte-identical to before (proved in `TransportBillingTests`).

## 9 Dec 2026: transport fee billing, T3 + T4
Student Transport card with previews, Areas page fee / frequency / due day and the fee-change dialog, "Bill existing assignments", promotion preview count and total, `TransportBillingController`. Design decisions unchanged: Docs/transport-fee-billing-design.md. Not built yet by decision: the months-billed setting page and the reasoned cancel of past-due transport dues. Script 37's history CHECK now also allows REPRICED and BILLED (script 37 was still scratch-only).

- 10 Dec 2026: `PUT /api/TransportAreas/{id}` now refuses a fee change (400, pointing to the previewed "Change fee" action); create still takes the first fee. Added `smss-api/check-applied-scripts.sql` (read only: scripts 31 to 37). Script 37 now widens the history event check on a database that ran its first copy.
