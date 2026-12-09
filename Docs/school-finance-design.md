# School finance: salaries, expenses, other income, transactions (design only)

Written 5 Dec 2026 on branch `05_Dec` (head `2b1dde1`). **Design only: no code, no migration, no database was touched.** It is based on reading the code and docs, not on running anything. Section 6.2 lists the decisions the owner must make; until then every "recommended" below is a proposal.

Scope: a school's own money. It is separate from the Super Admin's Company Finance (roles-workflow section 42) and Subscription & Billing (section 39): no shared table, service or screen, and neither is changed. No mobile work.

## 0. Summary of recommendations

| Topic | Recommendation |
|---|---|
| Salary | New table `tb_employee_salaries` (revision history). **No salary column on `tb_employees`.** |
| Ledger | **Read-only union over the source tables.** No copied transactions table in v1. The fee payment write path is not changed for the ledger. |
| Fee code | Touched once, in the refund stage: voiding a payment that has an active refund is refused. |
| Approval of expenses | None in v1. |
| Principal | Summary totals only. No per-employee salary, no transaction list. |
| Report period | Date range, with Financial year (April to March, default) and Academic year presets. |
| Bank accounts | Later. v1 has payment modes, an opening cash figure and cash/bank transfer entries. |
| Salary slips | Browser-printed page in the last stage. No server PDF. |

Facts found in the code that shape the design:
- `tb_fee_payments` has exactly one writer (`FeePaymentService.RecordPaymentAsync`) and one void path. It has `payment_date` (server time, cannot be back-dated), `receipt_number`, `status`, and an index on `(school_id, payment_date)`.
- A full-waiver payment has `amount = 0`.
- Existing "cash collected" figures use `fee_amount` only (no tax, no late fee).
- Employee endpoints are School Admin only, so the Accountant cannot use the employee form.
- Academic years of one school cannot overlap (service check and database exclusion constraint). They can leave gaps.
- `tb_employees` has no unique key on `(school_id, employee_id)`.
- Inventory sales are not built, so they put no money into finance.

## 1. Employee salary

### 1.1 Where it lives

A new table, `tb_employee_salaries` (columns in section 3). `TbEmployee` is loaded by many services (list in 1.5); a salary column there would sit one careless mapping away from a leak. A separate table means a response can only contain salary if someone writes a query for it.

- One row per revision: `monthly_amount`, `effective_from`, optional note, who and when.
- The salary **for a date** = the Active row with the latest `effective_from` on or before that date. The current salary uses today (India date, `SchoolClock`).
- A future-dated revision is allowed (a raise from next month). It shows as "Upcoming".
- A revision is never edited. A mistake is **voided with a reason** and entered again.
- `effective_from` cannot be before the joining date. Default: the joining date for the first row, today for later ones.
- If the joining date is moved later than an existing `effective_from`, the update is refused with a message.

**Later components (not v1):** `monthly_amount` stays the gross monthly figure. A later child table `tb_employee_salary_components` (salary_id, component, EARNING or DEDUCTION, amount) and a matching child of the salary payment can be added without changing v1 rows. The payment locks its own `amount`, so old months never change.

### 1.2 Employee with no salary

- Shown as **"Not set"**, never as 0.
- Payroll lists the employee with "Salary not set" and no Mark paid button; the API answers 409.
- The payroll page and Accountant dashboard show the count of active employees with no salary.
- Existing employees all start as "Not set". There is no backfill.

### 1.3 Add/Edit Employee form

- `EmployeeRequest` gains two **write-only** optional fields: `monthlySalary` and `salaryEffectiveFrom` (default: joining date). The salary row is written in the same database transaction as the employee.
- `EmployeeDto` and `EmployeeListItemDto` gain **nothing**. This is the main leak guard.
- The edit form reads the current salary from the finance salary endpoint. Omitting the fields on update means "no change". Sending the same amount as the current one is a no-op, so saving the form does not create revisions.
- A salary of 0 is rejected. Leave it blank if there is none.

### 1.4 Who sees salary

| Role | Salary figures |
|---|---|
| School Admin | Read and write |
| Accountant | Read and pay. Revising a salary: see question 4 |
| Principal | No per-employee figure. Only the "Salaries" total in summary reports |
| Teacher, Admission Staff, Store Keeper, Student, Guardian, Driver | Nothing, not even their own in v1 |
| Super Admin | Nothing (no school screen) |

A user with several roles gets the widest of them. The school always comes from the token.

### 1.5 Every place that returns employee data today

None of these gains a salary field. Names come from the golden file and a search for `_db.Employees`.

| Place | Returns | Who can reach it | Salary risk and rule |
|---|---|---|---|
| `GET /api/Employee` (list) | contacts, job, photo | School Admin | `EmployeeListItemDto` unchanged |
| `GET /api/Employee/{id}`, and the responses of create, update, toggle-status | full record | School Admin | `EmployeeDto` unchanged |
| `GET /api/Employee/me` | own record (same DTO) | any employee login | The most important one: same DTO, so unchanged |
| `GET /api/Employee/lookups` | masters, roles | School Admin | none |
| `GET /api/Employee/{id}/photo` | image | employee (own), School Admin, Principal | none |
| `.../documents` list, upload, download, remove | documents | School Admin | An uploaded appointment letter may state pay; it stays School Admin only |
| `.../create-login` | login id, password | School Admin | none |
| `EmployeeLeave` list, my, apply, decide, cancel | employee id and name | staff (checked in the service) | none |
| `ClassTeacher` eligible, list, current, history, assign | id and name | School Admin; `check` is decided inside the service | none |
| `Timetable` lookups, my, teacher grid; family timetable | teacher name | per service rules | none |
| Homework, assessments, attendance (marked by) | teacher name | per service rules | none |
| Report cards (preview, PDF, publish) | class teacher name | School Admin, Principal, Teacher; Student sees own published | none |
| Inventory recipients and issues | name | Store Keeper, School Admin (Principal reads issues) | none |
| Notices | only checks that the employee exists | | none |
| Principal, Teacher, School Admin dashboards | counts; teacher's own details | each role | no salary added |
| School stats, Subscription billing | head counts | | none |
| Import | **No employee import exists.** Import Masters creates designations and departments only; Student Import is students only | | If an employee import is built later, salary is a School Admin column and must not appear in error reports to others |
| Export | **No employee export or employee report exists** (CSV exports are attendance and fee reports) | | none |

Web screens: employee list, employee detail, employee form, employee documents, photo and login dialogs, My Profile, leave requests, teacher dashboard. Only the **form** and **detail** pages (both School Admin routes) get a salary section, filled from the finance endpoint. My Profile gets none.

**Tests that keep it so:** (a) a reflection test that no DTO outside the finance namespace has a property containing "Salary" except the two write-only fields on `EmployeeRequest`; (b) a response test on `/api/Employee`, `/{id}` and `/me` for an employee with a salary, asserting the amount is not in the JSON; (c) logs and error messages never include the amount.

## 2. The ledger

### 2.1 The two options

| | A. `tb_finance_transactions`, written in the same transaction as each source | B. Read-only union over the source tables (recommended) |
|---|---|---|
| Correctness | Two copies of each fact. Correct only if every writer, now and later, posts. A repair script or a new writer that forgets makes silent drift | One copy. Cannot drift |
| Double posting | Needs unique `(school_id, source_type, source_id)` | Impossible by construction |
| Void | A reversal row (`FEE_VOID`...) with its own unique key | The source row is already `Voided` with who, when and why |
| Existing data | Backfill of every historical fee payment, verified | Nothing to backfill: history appears at once |
| Performance | One index, fastest | A union of five small indexed queries. Enough for a school's volume (thousands of rows a year) |
| Audit | A second append-only trail | The sources are the trail |
| Bank reconciliation later | A column on the row | A side table `tb_bank_reconciliation` keyed by `(source_type, source_id)` |
| Risk to fee payments | **Changes the money transaction**: a posting bug fails a fee collection | **None** |
| New source later | Writer code plus backfill | One more branch in the query |

**Recommendation: B.** The owner's requirement ("all money transactions are saved") is met because every source already saves its own transaction. A would add risk to the busiest, working path to gain speed that is not needed. If periods ever get locked or volumes grow, A can be built later by materialising B's query, which is then also its backfill.

Build B as **one parameterised SQL query in one finance repository** (`UNION ALL`), not a database view: each branch filters its own indexed column with the school id and the date bounds. Every report, the cash book, the exports and the dashboard use this one query, so they cannot disagree.

### 2.2 What each branch yields

Columns: `source_type, source_id, voucher_no, txn_date, direction (IN|OUT), amount, payment_mode, reference, category, party, description, status, void_date, void_reason, recorded_by, recorded_at`.

| source_type | From | Direction | txn_date | Voucher | Notes |
|---|---|---|---|---|---|
| `FEE` | `tb_fee_payments` | IN | India date of `payment_date` | `receipt_number` | `amount` = total received, with fee, late fee and tax as separate columns. Rows with amount 0 (full waiver) are left out |
| `INCOME` | `tb_school_incomes` | IN | `income_date` | `INC-` | |
| `EXPENSE` | `tb_school_expenses` | OUT | `expense_date` | `EXP-` | |
| `SALARY` | `tb_salary_payments` | OUT | `payment_date` (not the salary month) | `SAL-` | |
| `REFUND` | `tb_fee_refunds` | OUT | `refund_date` | `RFD-` | |

Cash/bank transfers (3.1) are not income or expense. They appear only in the cash book.

**Difference from existing fee screens:** finance income from fees is the total received; the Fee Dashboard shows fee only. Reports must show Fee, Late fee and Tax as separate lines so the two can be matched. Tax collected is money owed onward, so it is labelled as such, not merged into fee income.

### 2.3 How a void is shown

- A void means "this entry was wrong". Voided rows are **left out of every total**, exactly as fee reports do today.
- The transactions list can show them (filter "Include voided"), struck through, with who, when and why.
- Money really paid back is **not** a void. It is a refund (5.7), a dated outflow of its own.
- Because totals exclude voided rows, voiding changes the totals of an earlier day or month. Reports therefore show a notice: "N entries dated in this period were voided after it ended", linking to them. Locking closed periods is question 8.

### 2.4 Voucher numbers

- Per school, per type, per calendar year of recording, like receipts: `EXP-2026-0001`, `INC-2026-0001`, `SAL-2026-0001`, `RFD-2026-0001`, `TRF-2026-0001`. Fee rows keep their receipt number.
- Allocated inside the writing transaction after `pg_advisory_xact_lock(hashtextextended('finance-voucher:' || school_id, 0))`. This is a different key from the receipt lock, so finance entries never queue fee collections.
- Unique `(school_id, voucher_number)`. Never reused; a voided row keeps its number.
- A back-dated entry gets the next number of today's year; the voucher date and the entry date can differ.
- **Double submit:** expense, income, refund and transfer requests carry a client-generated `requestId`, unique per school. A repeat returns the row already made. Salary is protected by the one-per-month index as well.

### 2.5 Periods and academic years

- Finance is **cash basis**: an entry counts on the date the money moved.
- Reports take `from` and `to` (at most 60 months). Presets: today, this month, last month, financial year, academic year.
- The Academic year preset is that year's start and end dates. Finance tables carry **no `academic_year_id`**. Dates in a gap between years appear in date-range and financial-year reports but in no academic-year report.
- A fee payment that pays an earlier year's dues counts on its payment date. The fee income report can also split it by the year of the dues, through `allocation → due → fee item → academic_year_id`.
- **A closed academic year still allows finance entries.** Closing blocks configuration and academic records, while fee payments and voids keep working today; finance follows the same rule. The finance code does not call `IsYearClosedAsync`.

## 3. Tables, migration, audit

Common rules for every new table: `tb_` prefix; `school_id varchar(100) NOT NULL` FK to `tb_schools`; `bigint GENERATED ALWAYS AS IDENTITY` ids; money `numeric(12,2)`; `timestamptz` stamps; user columns FK to `tb_users`. Every query filters `school_id` from the token; no request carries a school id; another school's id answers 404. Cross-table references use composite keys that include `school_id`, so the database itself refuses a cross-school link.

"**Void columns**" below means `status varchar(20) NOT NULL DEFAULT 'Active'` (`Active`, `Voided`), `voided_by`, `voided_at`, `void_reason`, and a CHECK that a Voided row has all three with a non-blank reason. "**Stamp columns**" means `recorded_by`, `created_at`, `updated_at`.

### 3.1 Tables

**`tb_employee_salaries`**: `salary_id`, `school_id`, `employee_id varchar(20)`, `monthly_amount > 0`, `effective_from date`, `note varchar(500)`, void and stamp columns.
FK `(school_id, employee_id)` → `tb_employees`. Unique `(school_id, employee_id, effective_from) WHERE status='Active'`. Index `(school_id, employee_id, effective_from DESC)`.
Requires a new `UNIQUE (school_id, employee_id)` on `tb_employees` (additive; the only change to an existing table).

**`tb_salary_payments`**: `salary_payment_id`, `school_id`, `employee_id`, `period_month` (1-12), `period_year` (2000-2100), `salary_id` (the revision used), `salary_amount` (that revision's figure, copied), `amount > 0` (what was paid, locked), `difference_note` (required when `amount <> salary_amount`), `payment_date date`, `payment_mode`, `reference varchar(100)`, `voucher_number`, `remarks`, void and stamp columns.
**Unique `(school_id, employee_id, period_year, period_month) WHERE status='Active'`.** Unique `(school_id, voucher_number)`. Index `(school_id, payment_date)`, `(school_id, period_year, period_month)`.

**`tb_finance_categories`** (school-owned): `category_id`, `school_id`, `kind` (`EXPENSE`, `INCOME`), `category_name`, `isactive`, stamps. Unique `(school_id, kind, lower(category_name))`, and `UNIQUE (school_id, category_id, kind)` for the composite FKs. Suggested names are added by a button on the screen (no seeding of schools by script, no change to registration). Expense suggestions have no "Salary" entry, and the server refuses that name, so salaries cannot be counted twice.

**`tb_school_expenses`** and **`tb_school_incomes`** (same shape): `expense_id` / `income_id`, `school_id`, `expense_date` / `income_date`, `category_id` (composite FK with school and kind), `amount > 0`, `paid_to` / `received_from varchar(200)`, `description varchar(1000)`, `payment_mode`, `reference`, `voucher_number`, `request_id uuid`, void and stamp columns.
Unique `(school_id, voucher_number)`, `(school_id, request_id)`. Index `(school_id, date)`, `(school_id, category_id)`.

**`tb_finance_attachments`**: `attachment_id`, `school_id`, `expense_id` (composite FK), `storage_key`, `file_name`, `content_type`, `file_size`, `uploaded_by`, `uploaded_at`, `removed_by`, `removed_at`.

**`tb_school_finance_settings`** (one row per school): `school_id` PK, `opening_cash >= 0`, `opening_date`, stamps.

**`tb_cash_transfers`**: `transfer_id`, `school_id`, `transfer_date`, `direction` (`CASH_TO_BANK`, `BANK_TO_CASH`), `amount > 0`, `reference`, `voucher_number`, `request_id`, void and stamp columns.

**`tb_fee_refunds`**: `refund_id`, `school_id`, `payment_id`, `student_id`, `amount > 0`, `refund_date`, `payment_mode`, `reference`, `reason` (required), `voucher_number`, `request_id`, void and stamp columns. FK to `tb_fee_payments`; the service checks school and student under the payment's row lock. Index `(school_id, refund_date)`, `(payment_id)`.

Payment modes: the existing `PaymentModes` list (Cash, Cheque, UPI, Card, Bank Transfer, Online) for expense, income and refund, with a CHECK. Salary: Cash, UPI, Bank Transfer, Cheque.

### 3.2 Migration plan

Our RUN-ME style: one transaction, `current_database()` notice, pre-checks that stop before any change, idempotent ("ALREADY MIGRATED"), verification that existing row counts are unchanged, rollback written in the header, `pg_dump` first. `Docs/deploy-order.md` currently ends at number 32, so:

| # | Script | Creates |
|---|---|---|
| 33 | `smss-fin-s1-salary-RUN-ME.sql` | unique key on `tb_employees`, `tb_employee_salaries` |
| 34 | `smss-fin-s2-payroll-RUN-ME.sql` | `tb_salary_payments` |
| 35 | `smss-fin-s3-income-expense-RUN-ME.sql` | categories, expenses, incomes, attachments |
| 36 | `smss-fin-s4-cashbook-RUN-ME.sql` | finance settings, cash transfers |
| 37 | `smss-fin-s6-refunds-RUN-ME.sql` | `tb_fee_refunds` |

**Numbers as built (8 Dec 2026), replacing the plan above:** 33 = stages 1 and 2, 34 = stages 3 and 4, 35 = drivers as employees (`drivers-as-employees-design.md`), **36 = stage 6 (refunds)**.

Each runs before the API build that maps it, twice on a scratch copy first. Also update: `deploy-order.md`, `PurgeSeed.sql` (the purge test needs a row in every tenant table; the purge script finds the tables itself), and the purge and backup notes for bill files in the private store.

### 3.3 Audit trail

- Money fields, date, mode and category are **never updated**. A correction is void plus a new entry. Only description, reference and attachment can be edited on expense and income; each edit sets `updated_at` and writes the old and new value to the application log.
- No hard delete anywhere. Removed attachments are flagged and the file is kept.
- Every row says who recorded it and who voided it, when and why. All user ids come from the token.
- Salary revision history is its own audit.
- No separate audit-log table in v1.

## 4. API, roles, screens

### 4.1 Endpoints

All under `/api/SchoolFinance/...`. Every response uses `{status, statusCode, message, data}`. State changes are POST (PATCH is blocked here). Each controller action refuses by role **before** calling the service, so the golden matrix records the true reach. SA = School Admin, AC = Accountant, PR = Principal.

| Endpoint | SA | AC | PR |
|---|---|---|---|
| `GET salaries?search=&missing=` and `GET salaries/{employeeId}` (current and history) | yes | yes | no |
| `POST salaries/{employeeId}` (new revision), `POST salaries/revisions/{id}/void` | yes | question 4 | no |
| `GET payroll?month=&year=` | yes | yes | no |
| `POST payroll/payments`, `POST payroll/payments/{id}/void` | yes | yes | no |
| `GET payroll/payments/{id}/slip` | yes | yes | no |
| `GET categories?kind=` | yes | yes | no |
| `POST categories`, `PUT categories/{id}`, `POST categories/{id}/toggle-status` | yes | yes | no |
| `GET/POST expenses`, `GET/PUT expenses/{id}`, `POST expenses/{id}/void` | yes | yes | no |
| `POST expenses/{id}/attachments`, `GET .../attachments/{aid}/download`, `POST .../remove` | yes | yes | no |
| Same set for `incomes` (no attachments) | yes | yes | no |
| `GET transactions?from=&to=&type=&direction=&mode=&category=&includeVoided=&search=&page=` | yes | yes | no |
| `GET cashbook?date=` | yes | yes | no |
| `POST transfers`, `POST transfers/{id}/void` | yes | yes | no |
| `GET settings` | yes | yes | no |
| `PUT settings` (opening cash and date) | yes | no | no |
| `GET reports/summary?from=&to=` (monthly and by category) | yes | yes | yes, totals only |
| `GET dashboard` | yes | yes | no |
| `GET refunds`, `POST fee-payments/{paymentId}/refunds`, `POST refunds/{id}/void` | yes | yes | no |

Teacher, Admission Staff, Store Keeper, Student, Guardian, Driver and Super Admin: 403 everywhere. `reports/summary` returns no party, employee or voucher detail, so it is the same safe shape for the Principal.

**Golden role file:** each action adds one line to `smss-api-tests/golden/endpoint-role-matrix.txt` (about 35). No existing line changes. `EmployeeController` lines stay the same. Rewrite with `SMSS_WRITE_GOLDEN=1` once per stage and review the diff: any finance line naming a role other than School Admin, Accountant or Principal is a bug.

### 4.2 Screens

New folder `features/school-finance/`, routes mounted at root under `/finance`, entries in `ROUTE_ROLES` (the single source for sidebar and guard) and a "Finance" group in `layouts/main-layout/nav.config.ts`.

| Screen | Route | Content |
|---|---|---|
| Employee form | existing | "Salary" card: monthly salary, effective from (default joining date); on edit shows current and "Revise" |
| Employee detail | existing | Salary card with history (School Admin) |
| Payroll | `/finance/payroll` | Month picker; employee, designation, salary, status (Not set / Unpaid / Paid), Mark paid dialog (amount, date, mode, reference, note if different), Void with reason, Revise salary; month totals. Shows name, id and designation only, no contacts |
| Expenses | `/finance/expenses` | List, filters, add dialog with bill upload, void |
| Other income | `/finance/income` | Same without upload |
| Categories | dialog or tab on the two above | with "Add suggested categories" |
| Transactions | `/finance/transactions` | Date range, type, in/out, mode, category, search, include voided; server paging; totals of the whole filter, not the page; links to receipt / voucher |
| Cash book | `/finance/cash-book` | One day: opening cash, cash received, cash paid, transfers, closing; below, non-cash movements by mode |
| Reports | `/finance/reports` (SA, AC, PR) | Monthly income / expense / salary / refunds / net; category-wise; fee, late fee and tax lines |
| Accountant dashboard | existing `/dashboard` | Add finance tiles from `GET dashboard` (today in and out, cash in hand, this month net, salaries unpaid, salaries not set). The existing dashboard endpoint and its fee tiles stay unchanged; a failed finance part is named as unavailable, never shown as 0 |
| Refund | student Fees tab, on a payment row | "Refund" dialog; the payment shows "Refunded ₹X" |

Reuse from Company Finance as **patterns** (copied, not shared): salary payment and void-reason dialogs, salary history dialog, expense form, overview layout.

**Exports:** CSV (the existing `csvCell` approach, with formula-injection protection) for transactions, cash book, payroll month and reports. Exports fetch the whole filtered set, with a date range limit. Payroll export is School Admin and Accountant only. Cash book and salary slip are printable pages. No XLSX or server PDF in v1.

**Net figure:** income minus expenses, salaries and refunds. Label it "Net cash movement", not profit: it ignores dues, unpaid salaries and tax owed.

## 5. Edge cases

**5.1 Salary revision mid-month.** The default amount for month M is the salary in force on the **last day of M** (or on the leaving date, if earlier). No proration. The dialog shows "Salary changed on 15th (was ₹X)" and the Accountant may edit the amount with a note.

**5.2 Joining or leaving mid-month.** Month is payable if it overlaps joining to leaving. Default is the full monthly figure with a visible "Joined on 15th" / "Left on 10th" notice; the Accountant enters the actual amount with a note. Months wholly before joining or after leaving are refused.

**5.3 Inactive or left employee.** A final month must still be payable after someone has left, so this differs from Company Finance:
- Date of leaving set: payable up to the leaving month, even if Resigned, Terminated, Retired or hidden.
- Inactive or Resigned/Terminated/Retired with **no** leaving date: refused, "Set the date of leaving or reactivate".
- On Leave: payable.
- Past payments always stay visible.

**5.4 Month with no salary.** No revision in force at that month's end: "Not set", cannot be paid. The user adds a salary with an earlier effective date (not before joining).

**5.5 Back-dated and future entries.** No future payment, expense, income, refund or transfer dates. Back-dating is allowed; `recorded_at` is shown beside the date. Salary cannot be paid for a month after the current one (no advances in v1). Salary months before the module existed can be recorded, but will count as outflows on whatever payment date is entered. Cash entries dated before the opening date are listed but excluded from the cash balance. Fee payments cannot be back-dated and this is unchanged.

**5.6 Voiding a salary after the month closed.** Allowed (SA, AC) with a reason. That month becomes unpaid and can be paid again. Totals of the original payment date drop and the report notice of 2.3 appears. A replacement counts on its own payment date.

**5.7 Fee refund.** roles-workflow section 23 puts refunds in this module.
- Recorded against one Active payment: amount, date, mode, reason.
- All Active refunds of a payment can never exceed its `amount`, checked after locking the payment row.
- A refund is **money out only**: it does not change the dues, allocations, receipt or its snapshot. The installment stays paid. If the fee should be owed again, the right action is void and re-collect.
- A payment with an Active refund cannot be voided ("Void the refund first"). Without this, the money would leave the books twice.
- Concession and zero-amount payments: nothing beyond `amount` can be refunded.
- Printable refund voucher: browser print, with the slip stage.

**5.8 Payment modes and bank accounts.** A cheque counts on the recorded date; a bounced cheque is voided with a reason (for a fee, the existing void). No clearing status and no bank accounts in v1. The cash book needs transfers, otherwise cash deposited in the bank would stay in the cash balance for ever.

**5.9 Negative cash.** A closing balance below zero is shown with a warning, not blocked: entries are often made out of order.

**5.10 Attachments.** Expense only; PDF, PNG, JPG, WEBP, up to 5 MB with signature check (`DocumentUploadValidator`); stored in the **private** store under `{schoolCode}/finance/...`; downloaded only through the authorised endpoint with `nosniff` and `no-store`; up to 3 per expense.

**5.11 Concurrency.** Two people marking the same month: the partial unique index lets one through, the other gets 409. Two refunds of one payment queue on the payment row lock. A void of an already voided row: 404, as for fees.

**5.12 Own salary.** An Accountant who is an employee sees all salaries, and could record their own payment. The audit shows it. Whether to forbid it is part of question 4.

**5.13 Other money not covered.** The school's payments to SMSS (subscription) are not posted automatically; the school records them as an expense if wanted. Loans, advances to staff, vendor credit and budgets are out of scope.

**5.14 Employee ids.** Salary history belongs to the employee record. A re-hired person with a new record starts a new history.

## 6. Build plan and questions

### 6.1 Stages

Each stage ends with its API tests, web specs, golden diff review, a two-run migration proof on a scratch copy, and a stop for the owner's word.

| Stage | Content | Main tests | Touches fee code? |
|---|---|---|---|
| S1 | Salary table, form fields, salary endpoints, detail card | history and date selection; one transaction with employee create; leak tests of 1.5; other school 404; roles | No |
| S2 | Payroll page, mark paid, void | double payment under parallel calls; amount locked after revision; window and leaver rules; voucher numbering | No |
| S3 | Categories, expenses, income, attachments | validation; request-id replay; void; file signature and tenant isolation of downloads | No |
| S4 | Transactions list, cash book, transfers, opening cash | every source appears once; voided excluded; zero-amount fee skipped; India day boundaries; cash balance across days; totals equal the sum of rows | **Reads only** `tb_fee_payments` |
| S5 | Reports, Principal view, Accountant dashboard tiles, CSV | report totals equal the transactions list; fee line equals the Fee Dashboard for the same dates; Principal payload has no names; academic and financial year bounds | Reads only |
| S6 | Refunds | cap under parallel calls; void blocked with active refund; dues and receipt unchanged; **all existing fee tests pass unmodified** | **Yes, the only stage** |
| S7 | Salary slip and voucher print pages | content, roles | No |

S1 to S3 come first so that S4 has data to show. Refunds are late because they are the only risk to working code.

**Containing the S6 risk:** one check added inside `VoidPaymentAsync`, inside its existing transaction, after `LockPaymentAsync`: "has an Active refund → 409". Refund creation takes the same row lock, so the two cannot race. Nothing in `RecordPaymentAsync`, receipt numbering, late fee, allocations or snapshots changes. The existing fee, void, late-fee, waiver and receipt-snapshot tests run unmodified before and after. The Fees tab gets a button and a label only. S6 can be dropped or deferred without affecting S1 to S5.

### 6.2 Decisions needed

1. **Expense approval?** The original workflow is Expense → Approval → Payment. *Recommend: none in v1.* Previous: approval step listed (section 23). New: record directly; School Admin or Accountant can void. Reason: nothing was requested, and many schools have one person doing both. Impact: an approval status can be added later without changing existing rows.
2. **What does the Principal see?** *Recommend: summary reports only (totals, including one salary total).* No per-employee salary and no transaction list. In a very small school a total can hint at individual pay; say if the salary line should be hidden too.
3. **Financial year or academic year?** *Recommend: both as presets, financial year (April to March) as default,* because accounts and audit in India run on it.
4. **May the Accountant revise salaries, and pay their own?** *Recommend: only the School Admin sets and revises salary; the Accountant reads and pays, including their own, which the audit shows.* This keeps one person from raising and paying themselves.
5. **Bank accounts in v1?** *Recommend: no.* Modes, opening cash and cash/bank transfers only. Accounts and reconciliation come later as new tables.
6. **Salary slips in v1?** *Recommend: yes, as a browser print page (save as PDF from the browser), last stage.* No server PDF, no email.
7. **Refunds: in this build, and should they reopen dues?** *Recommend: build as S6; money out only, dues unchanged.*
8. **Lock closed periods?** *Recommend: not in v1;* show the "voided after period end" notice. A lock would also have to stop fee voids, which changes fee behaviour.
9. **Ledger approach.** *Recommend: the read-only union (section 2).* A double-entry ledger with account heads is not part of either option; confirm it is not wanted.
10. **Finance categories school-owned?** CLAUDE.md asks to confirm scope for a new master. *Recommend: school-owned, with suggested names.*
11. **Part month salary.** *Recommend: no automatic proration; default full amount, editable with a note.*
12. **Mark several salaries paid at once?** *Recommend: yes, a small addition to S2* (selected employees, one date and mode, each its own voucher, all or nothing). Leave out if one at a time is enough.
13. **Is salary required when adding an employee?** *Recommend: optional,* so adding staff is never blocked and existing employees stay valid.

## 7. Not verified

- Nothing was run. Query speed of the union is a judgement from expected volumes, not a measurement.
- The role reach of the existing `ClassTeacher/Check` and `Timetable` teacher-grid endpoints is enforced inside their services; those rules were not re-read. They return no salary data either way.
- Cheque bounce handling for fees relies on the existing void and was not exercised.
- Tax and accounting treatment (GST on income, statutory payroll) is not covered and needs the owner's accountant if it matters.

## 8. Owner decisions (5 Dec 2026) and what is built

These replace anything above that says otherwise.

1. No expense approval in v1 (every entry records who made it; a void needs a reason).
2. Principal: summary totals only, never a per-employee salary.
3. Both financial year (April to March by default) and academic year.
4. **Changed:** only the School Admin revises salaries. An Accountant cannot mark their own salary paid; the School Admin may pay their own.
5. No bank accounts in v1, but the cash book has an opening balance and "deposited to bank / withdrawn from bank" entries.
6. Salary slips in v1, printed from the browser, last stage.
7. **Changed:** refunds are built; dues stay unchanged; School Admin only with a reason; never above the unrefunded amount; voiding a payment with an active refund is refused.
8. No period lock. Voiding an entry dated in an earlier month needs the School Admin and a reason; reports show a notice.
9. Combined read-only query; no copied transactions table; no double entry.
10. Per-school categories with suggested names, created at school registration (same transaction) and lazily for existing schools.
11. No automatic pro-rating; the amount is editable with a note.
12. Bulk mark-paid: each salary its own record, per-row results, partial failure reported.
13. Salary optional at employee creation; payroll flags "salary not set".

**Built:** stage 1 (salary storage, employee form, revision history, leak tests) and stage 2 (payroll). Script 33; not applied to the real database. 

**Built (7 Dec 2026):** stage 3 (categories (10), expenses, other income, bills). Script 34, which also holds the cash book tables of stage 4; not applied to the real database. Suggested categories are added automatically (registration, or first use), not by a button as section 3.1 proposed. Stage 4 (transactions list, cash book, opening balance, bank entries) is also built; refunds will add their branch to the same query (`SchoolLedgerRepository`).

**Built (8 Dec 2026):** stage 5 (reports, Principal totals, Accountant dashboard figures) and stage 7 (salary slips); no schema change. Voucher print pages (named in 6.1 beside the slip) and stage 6 are not built.

**Owner decision (8 Dec 2026):** the earlier-month void rule for fee receipts moves into stage 6 (refunds), the one stage that may touch the fee payment write path.

**Owner decisions (8 Dec 2026, after stages 5 and 7):**
- The Principal's salary total shows "—" when fewer than 3 salary payments were paid in the period, in every Principal view. Built so that total expense and net cash movement are withheld with it (either one gives the figure away). Not covered: comparing the financial and academic views, or the same running year on two dates, can still show the difference made by one or two payments.
- The salary register is labelled "by paid date".

**Decided for stage 6, not built (8 Dec 2026):** script 36 (the stage 6 migration) also snapshots the employee's name and designation on each salary payment at payment time, and salary slips print from the snapshot. Until then a slip shows the employee's current name and designation. To settle in that stage: what the rows paid before the script get (they have no snapshot).

**Other owner decisions (8 Dec 2026):** the financial year stays fixed at April to March (no per-school start month). Staff viewing their own slips and voucher print pages are later items.

**School Admin dashboard (8 Dec 2026):** the two expense tiles were still the pre-finance placeholder, because stage 5 listed only the Accountant dashboard (6.1). Now: expenses (recorded expenses plus salaries paid, voided left out) for this month and for every date of the viewed academic year, each with its salary part, and "Net this month" (all money in minus expenses), all from the ledger query. Previous decision: no salary added to the School Admin dashboard (2.x table). New decision: salary totals on it, for the School Admin only. Reason: the owner's instruction. Impact: one more response carries salary money; with one payment in a period the total equals that payment. The Principal dashboard is unchanged (no expense figures).

**Differences from the design above:** the `GET salaries?search=&missing=` list endpoint was not built (payroll flags missing salaries); voiding something already voided answers 404; reports offer a financial or an academic year only (no free date range, so the Principal cannot narrow the salary total); the Principal gets the totals without the month and category breakdown.

**CSV of the transactions list, cash book and payroll month (8 Dec 2026):** built in the browser from the screen's own read, like the report exports, so no new endpoint and the same roles (School Admin, Accountant). The transactions file holds the whole filtered list (read in pages of 100); it is refused rather than written incomplete above 10,000 lines or when the list changes while being read. Voided amounts are in their own column.

**Built (9 Dec 2026): stage 6, fee refunds** (script 36; scratch only). Owner decisions followed as given: a refund is its own money-out entry linked to a fee payment; School Admin records and voids it (an Accountant is refused); a reason is required; the amount can never exceed the payment's total minus its Active refunds (checked after locking the payment row, so parallel refunds queue); the student's dues, the payment's allocations and the receipt are never touched (a database test compares a fingerprint of payments, allocations and dues, and the receipt JSON, before and after); refunds are money out in Transactions, the cash book (when Cash), the finance reports (own "Fee refunds" line inside total expense and net, and a "Fee refund" category row), the Accountant's finance tiles and the School Admin dashboard's expense and net tiles, with voided refunds left out of every figure; a payment with an Active refund cannot be voided ("Void the refund first"); a voided payment cannot be refunded; vouchers `RFD-<year>-NNNN` per school under the finance lock (taken after the payment lock, always in that order); the date is an India date, never in the future; amount, date and mode are locked.
- **Earlier-month void of a fee receipt** now needs a School Admin (an Accountant gets 403 with the reason), plus the reason that was always required. This is the only change to `VoidPaymentAsync` besides the one refund guard; `RecordPaymentAsync`, receipt numbering, late fees, allocations and snapshots are untouched, and every existing fee, receipt and late-fee test ran unmodified.
- **Differences from the design above, to overrule if wrong:** (1) reading the refund list is School Admin and Accountant (they already see every refund as a line in Transactions); only recording and voiding are School Admin only. (2) A refund cannot be dated before its payment. (3) A payment with nothing paid (a full waiver) has nothing to refund. (4) The Principal's totals show "Fee refunds" as a line (it holds no salary); the "—" rule for salaries, total expense and net is unchanged and still hides all three together. (5) The School Admin dashboard's "expenses" tiles now include refunds (all money out), so its net falls by them.
- **Salary slips** print the employee's name and designation as they were when the salary was paid (snapshot written at payment time). Payments made before script 36 got the employee's current name and designation once, by the script.
- Screens: the student's Fees tab (a "Refunded" column, a Refund button for a School Admin while something is left, a Refunds list with Void), the Transactions type filter, and the Reports totals and months.
