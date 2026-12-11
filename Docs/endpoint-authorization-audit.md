# Endpoint authorization audit (26 Nov 2026)

Two automated guards now stand behind this audit (`smss-api-tests`): `EndpointAuthorizationGuardTests` and `EndpointRoleMatrixTests` (golden file `golden/endpoint-role-matrix.txt`).

## 1. Every controller action and its authorization (554 actions, 90 controllers)
| Kind | Actions | How it is guarded |
|---|---|---|
| `[Authorize]` (any signed-in user; roles are then checked in code or in the service) | 469 | the guard test fails when an action has none |
| `[SuperAdminOnly]` filter (role matched by NAME in one place) | 70 | same |
| `[AllowAnonymous]` | 12 | on the allow-list below, each with a reason |
| no attribute at all | 2 (`Home.Get`, `SystemSetup.BootstrapSuperAdmin`) | on the allow-list below |

There is no `[Authorize(Roles = ...)]` attribute on any action any more (the old commented-out ones are in `MasterDataController`, which is Super-Admin only by its filter). Role rules live in code (`User.CanPromoteStudents()`, `Refuse()` helpers) or in the service (class-teacher, own-record and access-helper checks). That is why the second guard exists.

### The allow-list (the ONLY anonymous actions) and why
| Action | Reason |
|---|---|
| `AuthController.Login` | signing in: no token yet; per-login-id and per-address throttle |
| `AuthController.Refresh` | trades a single-use refresh token (the access token has expired) |
| `AuthController.Logout` | ends a session with the refresh token in the body; it can revoke only its own session |
| `ParentAuthController.CheckLink`, `SetPassword` (covers reset too), `Forgot` | the public parent pages: the hashed single-use link token is the credential; per-address and per-contact limits; `Forgot` answers the same for any contact |
| `PublicEnquiriesController.Submit` | the marketing site's Contact / Demo form: honeypot, validation, rate limit |
| `PublicSiteController.SchoolMap` | only latitude and longitude of Active schools the Super Admin switched on, never the platform school; cached; rate limited |
| `WhatsAppWebhookController.Verify`, `Receive` | Meta calls them: verify token / `X-Hub-Signature-256`; 404 unless configured |
| `DriverDutyController.Location`, `End` | the driver phone's background task uses the duty TRACKING TOKEN, never the JWT |
| `HomeController.Get` | a one-line greeting, no data |
| `SystemSetupController.BootstrapSuperAdmin` | 404 unless `Bootstrap:Enabled`, needs `X-Setup-Key`, refuses once a Super Admin exists (set `Bootstrap__Enabled=false` in production) |

## 2. Who can reach what (the behavioural guard)
For each of the 469 signed-in, non-Super-Admin actions the test calls the action with fake services behind it, as a user holding ONLY one role (Student, Guardian, Teacher, Accountant, Admission Staff, Store Keeper, Driver, Principal, School Admin), and records whether the call got through to the service layer. The result is the golden file; a new endpoint that a role can reach, or a role that stops being gated, changes a line and fails the build until the file is rewritten on purpose (`SMSS_WRITE_GOLDEN=1`).

Reaches the service, per role (of 469): Student 99, Guardian 81, Teacher 118, Accountant 101, Admission Staff 99, Store Keeper 114, Driver 83, Principal 204, School Admin 386. Most of the Student / Guardian / Driver number is the shared read-only lookups (years, classes, sections, subjects, fee types and structures, masters, calendar, notices, the Family endpoints, which are guardian- or student-only inside the service).

**Writes that a Student, Guardian or Driver login reaches the service for, and where each is refused** (all read in the code):
| Action | The check |
|---|---|
| `AttendanceController.Submit` | `MayMarkAsync`: only the section's class teacher or a School Admin (403) |
| `StudentLeaveController.Apply`, `Cancel`, `Decide` | `MayHandleAsync`: only a School Admin or the student's class teacher (403); the request is looked up by the token's school |
| `StudentLeaveController.ApplyMy`, `CancelMy` | the login's own student record only |
| `EmployeeLeaveController.Apply`, `Cancel` | yourself (or a School Admin on your behalf); only the applicant or a School Admin may cancel |
| `PasswordResetController.Reset` | the service: Super Admin (a School Admin's login) or School Admin (any login of their OWN school); everyone else 403 |
| `AuthController.ChangePassword`, `DeviceController.Register`, `Unregister` | the caller's own account / device |

No real hole was found, so there is no fix commit.

## 3. Does every id belong to the token's school?
- **The school is never taken from the client.** 36 actions carry a `schoolId` in the URL (Student, Admission, Document Type, Onboarding, School Registration, Subscription, WhatsApp sender). Every school-level one compares it with the token's school and answers 403 (`RejectForeignSchool` / `Gate`); the ones that really take another school (School Registration, Subscription, Invoices, Super Admin schools) are `[SuperAdminOnly]`, and `WhatsAppSender.Save` is Super-Admin-only in code.
- **Repositories.** 226 repository methods take an id with no school parameter. Almost all are records inside a result, global lookups (masters, genders, blood groups) or platform tables (company finance, enquiries, subscription invoices: Super Admin only). The ones that look up by id alone were read at their call sites and each runs after a school-scoped load: assessment marks (`LoadForChangeAsync(schoolId, ...)`), payment allocations (`LockPaymentAsync(schoolId, ...)`), fee-structure lines (structure loaded by school), back-dating (`GetByIdAsync(schoolId, ...)` first), report cards and bulk cards (`AuthorisePublicationAsync`), notices (`GetRowAsync(schoolId, ...)`), the report-entry screens (exam subject, scheme, term and section are all resolved with the school id before the id-only reads).
- **Student search (30 Nov 2026):** `GET api/Student/search` (`StudentSearchController`, read-only) takes the school from the token only; every statement filters by `school_id` and the PROMOTION_OUTCOME year must belong to the school (another school's year is the same 404). Only School Admin and Principal reach the service (the golden file has one new line: `StudentSearchController.Search(...) => Principal|School Admin`); Teacher, Accountant, Admission Staff, Student, Guardian, Driver, Store Keeper and Super Admin get 403 before the service. Covered by `StudentSearchTests` (cross-school isolation in every scope, the year ownership check, role allow/deny, no extra fields). Details: `Docs/student-search.md`.
- **Drivers as employees (8 Dec 2026):** no controller action was added or re-gated, so the golden role file is unchanged. What changed is INSIDE services, which the golden file cannot see: a Driver login now has an employee record, so `NoticeController` shows it STAFF notices and `EmployeeLeaveController.Apply` / `My` / `Cancel` work for its OWN leave only (another employee id is 403). `EmployeeController` and `SchoolFinanceController` still refuse the Driver role. `DriversController.Create` (School Admin only) now accepts a write-only salary. Covered by `DriversAsEmployeesTests` and `SchoolSalaryLeakTests`.
- **Receipts / certificates / leavers / section changes:** school-scoped in the SQL and covered by cross-school 404 tests (6c, 8a, 8b, 8c).
- **Not proven by reading alone:** nothing found missing. Two small notes: `NoticeController.Get` answers 403 (not 404) for a notice of the same school that is not addressed to the caller (no cross-school leak); and the per-action cross-school tests exist for each feature stage, not for all 468 actions one by one.

**Added 3 Dec 2026:** `AcademicYearController.GetSetupSummary` (`GET api/AcademicYear/{id}/setup-summary`) answers School Admin and Principal only (every other role, including Super Admin, gets 403 before the service); the school comes from the token and a foreign year is a 404. One new line in the golden file; covered by `YearSetupSummaryTests`.

## 4. How to keep it true
A new action without `[Authorize]` fails `Every_action_has_explicit_authorization_or_is_on_the_allow_list_with_a_reason`. A new action a Student, Guardian or other role can reach fails `The_roles_that_can_reach_each_signed_in_action_are_exactly_the_golden_matrix` until the golden line is reviewed. A GET named like a write fails `Every_non_anonymous_action_that_writes_is_a_POST_PUT_or_DELETE_never_a_GET`.

## 5. Read access to student records and fees (4 Dec 2026)

**Findings before the change**

| # | Finding | Severity |
|---|---|---|
| 1 | Student, Guardian or Driver reading another student's data by changing an id on the fee preview, fee items, dues or fee-structure routes: **not possible** (no student id and no student data on preview / structures; fee items and receipts are own-only; the rest was closed). | none |
| 2 | Store Keeper could read any student's full profile (date of birth, contacts, guardians), photo, and class lists with fee totals and outstanding amounts. | High |
| 3 | Admission Staff had the same, with no screen using it. | Medium |
| 4 | Any signed-in school user could read fee types, every fee structure and the fee preview. | Low |
| 5 | Some attendance and student-leave routes answer 403 for a real student id and 404 for an unknown one (the id's existence can be probed; no data). **Closed 5 Dec 2026**, see below. | Low |

**Now** (each an allow-list; anyone else is 403 before the service, custom roles included)

| Endpoints | Roles |
|---|---|
| `GET api/Student/{schoolId}`, `GET api/Student/{schoolId}/{studentId}` | School Admin, Principal, Accountant (limited profile) |
| `GET api/Student/{studentId}/photo` | the same, a Teacher (own sections), a Student (own) |
| `GET api/FeeType`, `/{id}`, `GET api/FeeStructure`, `/{id}` | School Admin, Principal, Accountant |
| `GET api/StudentFee/preview` | School Admin, Principal, Accountant, Admission Staff |

`GET api/FeeStructure/frequencies` stays open (a global lookup, no school data). Parents and students keep their own data through `api/Family` and `api/Student/me/*`; no mobile screen calls a changed endpoint. Tests: `StudentReadAccessTests` (role allow/deny per endpoint; own-record and cross-student on the database), golden file updated (8 lines).

**Id probing closed (5 Dec 2026).** A real record the caller may not touch now answers with the same status code and message as a made-up id. School Admins and the section's class teacher are unaffected. Tests: `StudentIdProbeTests`.

| Call | Both answer |
|---|---|
| `GET api/Attendance/student/{studentId}` | 404 "Student not found." |
| `POST api/StudentLeave` | 400 "The selected student was not found for your school." |
| `PUT api/StudentLeave/{id}/decide`, `POST api/StudentLeave/{id}/cancel` | 404 "Leave request not found." |
| `POST api/StudentLeave/my/{id}/cancel` | 404 "Leave request not found." (already so) |

Not covered, because no student or leave-request id is involved: the section-id routes (`GET api/Attendance/section/{sectionId}`, the monthly report, submit, the leave list by section) still tell a section that is not the caller's from one that does not exist.

## 6. School finance: salary and payroll (5 Dec 2026)

7 new actions in 1 new controller (`SchoolFinanceController`), so the totals in section 1 grow to 561 actions and 91 controllers. All need a signed-in user; the school and the recording user come from the token; another school's id answers 404.

| Call | Allowed |
|---|---|
| `GET api/SchoolFinance/salaries/{employeeId}` | School Admin, Accountant |
| `POST api/SchoolFinance/salaries/{employeeId}`, `POST api/SchoolFinance/salaries/revisions/{salaryId}/void` | School Admin |
| `GET api/SchoolFinance/payroll` | School Admin, Accountant |
| `POST api/SchoolFinance/payroll/payments`, `.../payments/bulk` | School Admin, Accountant (not the Accountant's own salary) |
| `POST api/SchoolFinance/payroll/payments/{id}/void` | School Admin, Accountant (the Accountant's own payment, or an entry dated in an earlier month: School Admin only) |

`POST/PUT api/Employee` (School Admin) accept an optional write-only `monthlySalary` and `salaryEffectiveFrom`.

**Salary is returned nowhere else.** `SchoolSalaryLeakTests`: (1) only the listed source files touch the salary tables; (2) no DTO outside school finance has a salary member (the two write-only request fields aside); (3) every GET action of every controller is called as each role against seeded salaries and the answers are searched for the amounts: only the salary and payroll reads for School Admin and Accountant contain them. The writes that handle salary (employee create and update, mark paid, bulk, void) are also called as every role: employee answers never carry it, payroll answers carry it only for the two finance roles, and no error message does. The application log (EF Core's SQL included) holds no amount, also when the database itself rejects the row. This relies on sensitive data logging and PostgreSQL "Include Error Detail" staying off (a test checks the code and appsettings; do not turn it on in a server's connection string). The Principal gets no salary data; totals-only reporting comes with a later stage.


## 7. School finance: expenses and other income (7 Dec 2026)

17 new actions in 1 new controller (`SchoolFinanceBooksController`): 578 actions and 92 controllers in total. School Admin and Accountant only (categories, expenses, other income, bill upload, download and remove); the Principal and everyone else get 403. The school and the recording user come from the token; another school's id answers 404. Voiding an entry dated in an earlier month: School Admin only. Bill files are in the private store and are served only by the download call (`nosniff`, `private, no-store`). Fee receipts and their void rules are unchanged.


## 8. School finance: transactions and cash book (7 Dec 2026)

6 new actions in 1 new controller (`SchoolLedgerController`): 584 actions and 93 controllers in total. School Admin and Accountant only (`transactions`, `cashbook`, `settings` read, `transfers` and their void); `PUT settings` (opening cash) is School Admin only. The Principal and everyone else get 403. The school and the recording user come from the token. `transactions` and `cashbook` carry salary lines with the employee's name: they are the only places besides salary and payroll that do, and `SchoolSalaryLeakTests` lists exactly these two.

## 9. School finance: reports and dashboard figures (8 Dec 2026)

3 new actions in 1 new controller (`SchoolFinanceReportsController`): 587 actions and 94 controllers in total. `reports/summary`: School Admin, Accountant and Principal. The Principal's answer holds the year's totals only (one salary total; no month, category, person, voucher or register), and no action takes a free date range, so the total cannot be narrowed to one payment. `reports/salary-register` and `dashboard`: School Admin and Accountant. Everyone else gets 403. The school comes from the token; another school's academic year is 404. The salary register is added to the list of `SchoolSalaryLeakTests`.

## 10. School finance: salary slip (8 Dec 2026)

1 new action (`SchoolFinanceController.GetSalarySlip`): 588 actions in total. School Admin and Accountant only; there is no "my slip", so no employee reaches any slip through their own login, and the Principal and everyone else get 403. Another school's payment is 404; a voided one is 409.

## 11. School finance stage 6: fee refunds (9 Dec 2026)

4 new actions in 1 new controller (`SchoolFinanceRefundsController`): 592 actions and 95 controllers in total. `POST fee-payments/{paymentId}/refunds` and `POST refunds/{id}/void`: **School Admin only** (Accountant, Principal and everyone else 403). `GET refunds` and `GET refunds/{id}`: School Admin and Accountant. The school and the recording user come from the token; a request carries no school, student or voucher; another school's payment or refund is 404 (and the database refuses a cross-school link by its composite key). The golden role file gains these four lines and no existing line changes.

**`FeePaymentController.VoidPayment`** keeps its roles (School Admin, Accountant) but now passes whether the caller is a School Admin to the service: a receipt dated in an earlier month is voided by a School Admin only (the Accountant gets 403 with the reason), and a payment with an Active refund cannot be voided (409). The role check is therefore also inside the service (default: not a School Admin), tested through the controller. Covered by `FeeRefundTests`.


## 12. Transport fee billing, T1 + T2 (9 Dec 2026)

No new endpoint, no changed role: 592 actions and 95 controllers as before, the golden role file is unchanged. `StudentTransportController.Assign` / `Remove` stay **School Admin only** and now also bill the student (assignment row, history row and the fee sync in ONE transaction); the user id for the audit rows comes from the token (`NameIdentifier`), the school from the token, never from the request. `Get` stays Principal | School Admin, but the locked fee, the override amount and its reason are returned **only** to a caller who can configure transport (School Admin); the Principal gets the assignment without them. A closed academic year refuses assign, change and stop (409). The Transport fee type (`tb_fee_types.system_key = 'TRANSPORT'`) cannot change code or optional flag, cannot be switched off while a student uses it, and cannot be added to a fee structure. Tests: `TransportBillingTests` (role matrix, cross-school isolation, Principal hiding).


## 13. Transport fee billing, T3 + T4 (9 Dec 2026)

7 new actions in 1 new controller and 2 new actions on an existing one: 599 actions and 96 controllers in total (golden role file rewritten on purpose).
- `StudentTransportController.PreviewAssign` / `PreviewRemove` (`POST api/StudentTransport/{id}/preview-assign|preview-remove`): **School Admin only**, same checks as the write they preview. A preview runs the real write inside a transaction under the per-school billing lock and rolls it back, so it answers with the rules of the real thing (closed year 409, override rules 400, another school's ids 404) and saves nothing.
- `TransportBillingController` (`api/TransportBilling`): `POST areas/{id}/fee-change/preview|apply` and `POST existing/preview|apply` are **School Admin only**; the school comes from the token and an area or student of another school is a 404. Apply needs `confirm: true`; an area fee change also carries `expectedCurrentFee`, and a stale preview is a 409 (two people applying at once: the lock lets one through, the other gets the 409). Only unpaid, not-yet-due installments are ever re-priced; a closed year's assignments are not even listed. `GET setting` (frequency and due day) is School Admin and Principal.
- `StudentTransportController.Get` now returns the amount charged to the Principal as well (one amount, like any fee line); the per-student override and its reason stay School Admin only.
- Audit rows: `tb_transport_area_fee_changes` (one per applied fee change), `tb_student_transport_history` events `REPRICED` (per student) and `BILLED` (per student billed by "bill existing assignments").
Tests: `TransportBillingActionsTests` (previews change nothing, applies match previews, role matrix for every role, cross-school isolation, closed year, concurrency, idempotence).
