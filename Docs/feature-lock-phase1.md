# Per-school feature lock: Phase 1 findings (10 Dec 2026)

Investigation only. No code, script or database was changed. Based on reading the code on branch `10Dec`; nothing was run.

## 1. Mapping

### Sidebar, routes and API

| Feature code | Sidebar / web routes | API (every action unless said) |
|---|---|---|
| `EXAMINATIONS` | Examinations group (8 items), `/examinations/schemes/new`, `/blank`, `/:schemeId`, `/my-report-cards` (student) | `ReportCard`, `ReportCardSettings`, `GradeScale`, `ReportScheme`, `ReportActivityArea`, `ReportSchedule`, `ReportMarks`, `ReportClass`, `ReportResult`, `Student/me/report-cards`; in `Family`: `children/{id}/exam-schedule` and the three `report-cards` actions |
| `FINANCE` | Finance group: Payroll, Expenses, Other Income, Transactions, Cash Book, Finance Reports | the five controllers on `api/SchoolFinance`: salaries and payroll, books (categories, expenses, incomes, attachments), ledger (transactions, cash book, settings, transfers), reports and dashboard, refunds |
| `INVENTORY` | Inventory group (7 items) | the nine `Inventory*` controllers (one attribute on `InventoryControllerBase`) |
| `PROMOTION` | `/promotion`, `/promotion/pending` | `Promotion` (preview, execute, pending, corrections) |
| `STUDENT_LEAVING` | `/student-leaving` | `StudentLeaving` |
| `SECTION_CHANGE` | `/section-change` | `SectionChanges` (including `history`) |
| `TRANSFER_CERTIFICATES` | `/transfer-certificates` | `TransferCertificates` |

Every other sidebar item and controller is open. Mobile uses the same API; the only mobile screens that touch a locked feature are the parent's **Exams** and **Report cards** tabs and the School Admin's money cards.

### Items that are neither clearly open nor one of the seven

| Item | Note | Recommendation |
|---|---|---|
| Assessments, My Results (class tests; also the "Marks" tab for teacher and student on mobile) | A separate module from report cards | Open |
| Salary fields on the employee form, employee profile, Add Driver | Finance data on open screens | Finance (section 2) |
| Fee refunds on the student Fees tab | Finance endpoint on an open screen | Finance (section 2) |
| "Report schemes" part of Copy setup (year copy) | Writes examination data from School Setup | Examinations: skip the part when locked |

## 2. Finance

- Payroll, Expenses, Other Income, Cash Book, Ledger (Transactions), Reports: the Finance group and `api/SchoolFinance`. Locking them touches no fee code. Collecting, voiding, receipts, late fees, fee reports and the fee dashboard are on other controllers and keep working.
- **Refunds** (`/api/SchoolFinance/refunds`, record from the student Fees tab):
  - Locked with Finance: no recording, listing or voiding.
  - The student Fees tab calls the refunds list for School Admin and Accountant, so it must skip that call when locked, or every Fees tab shows an error.
  - `FeePaymentService` still refuses to void a payment that has an Active refund. A school locked after it recorded refunds cannot void those payments until unlocked. A new school never has one.
- **Salary writes outside `SchoolFinance`:** `EmployeeService` create and update, and `DriverService` create, accept `monthlySalary`. A controller attribute cannot cover these. The service must refuse a sent salary with `FEATURE_LOCKED`, and the web must hide the fields.
- Salary reads: the employee profile salary card (`SchoolFinance`) and the School Admin dashboard totals (section 3).
- School registration still creates the finance categories. Harmless; left as it is.

## 3. Dashboards, alerts, search, links

| Where | What shows | Change needed |
|---|---|---|
| School Admin dashboard, web and mobile (`GET api/Dashboard/school-admin`) | Expenses this month and session, salary part, money in, net, fees-vs-expenses chart | The server must not send these when Finance is locked. Needs its own "locked" flag: today a missing figure reads "Unavailable" |
| Accountant dashboard | Finance tiles (`SchoolFinance/dashboard`) | Do not load |
| Principal dashboard | Latest published results, link to `/examinations/results` | Server leaves them out; web hides the panel |
| School Admin and Principal dashboards | Pending promotion tile | Hide |
| Student profile | "Section changes" history card | Hide |
| Student Leaving page | "Transfer certificates" button | Hide when TC is locked |
| Parent web and mobile | Exams and Report cards tabs | Hide |
| Top bar search | Page search built from the sidebar | Offer the same items with the lock, or leave them out for parents and students |
| Academic year setup summary | Report scheme count | Hide |
| **Store Keeper** | Lands on `/inventory` automatically | **Redirect loop** if Inventory is locked: the guard sends to `/dashboard`, which sends back to `/inventory`. Needs a locked page instead |

Student search has a "Promoted" result type. It is student data, not a Promotion screen, so it stays. I found no notification or push sent by any of the seven features.

## 4. Cross-feature effects

1. **Promotion locked blocks the year rollover.** I found no other way to enrol an existing student in a later year: admission, existing-student entry and import all create new student records. Such a school cannot take attendance or bill fees (an open feature) for its existing students in the new year until Promotion is unlocked.
2. **Student Leaving locked: a leaver cannot be recorded** (except by a promotion run's "Leave"). The student stays on rosters, keeps receiving fee reminders, keeps their login, and keeps counting in the per-student subscription bill. `Docs/student-leaving.md` lists everything that depends on the leaving outcome.
3. **Transfer Certificates unlocked, Student Leaving locked:** a certificate needs the outcome Left, Transferred out or Passed out. Only students with an outcome from a promotion run, or recorded before the lock, qualify. A new school with both Leaving and Promotion locked can issue none. A leaving recorded here cannot be corrected while Leaving is locked, and a promotion outcome cannot be corrected while Promotion is locked.
4. **Examinations locked:** students and parents lose the exam schedule and report cards, including ones already published. Nothing is deleted.

## 5. SQL check

Verified against `Docs/smss-db(14Nov).sql`: `tb_schools.school_id` is `varchar(100)` (primary key), `tb_users.user_id` is `bigint` (primary key), and `SUAD0000001` is the platform school. The foreign keys in the draft are valid.

Changes needed to the draft:

- **It is script 38, not 37.** 37 is `smss-transport-billing-RUN-ME.sql`. Also add 38 to `Docs/deploy-order.md`, `scripts/build-test-templates.sh` (it applies 16 to 37) and `smss-api/check-applied-scripts.sql`.
- Add the `public.` prefix, as the other scripts do.
- `lut_features.is_active` is not used by the stated rule. Either define what an inactive feature means or drop the column.
- The one-time grant writes no audit rows (`changed_by` is `NOT NULL`). Acceptable.

Purge scripts to extend: `scripts/purge-all-schools.py`, `Docs/smss-purge-all-schools-DESTRUCTIVE-RUN-ME.sql`, `smss-api/smss-api/purge-test-schools-pgadmin.sql`.

## 6. Notes for Phase 2

- The test project has no HTTP pipeline tests (no `WebApplicationFactory`), and an attribute filter does not run when a test calls a controller directly. "403 when locked on every mapped endpoint" needs either the `Microsoft.AspNetCore.Mvc.Testing` package, or a reflection test (every mapped action carries the attribute) plus tests of the filter itself. Recommended: the second, no new dependency.
- Existing template schools are unlocked by the script, so current tests are not affected. A test that registers a new school and calls a locked service path (salary on employee create) would need an unlock.
- Installed mobile builds will not know the lock: the parent tabs would show an error and the money cards "Unavailable" until the app is updated.

## 7. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| 1 | Class tests (Assessments, My Results): open, or part of Examinations? | Open |
| 2 | Refunds: locked with Finance? | Yes, as proposed in section 2 |
| 3 | Promotion locked for new schools, given it blocks the year rollover? | Keep locked only if unlocking at rollover is the intended sale; otherwise make it open |
| 4 | Student Leaving locked for new schools, given effect 2? | Make it open |
