# SMSS — Complete Role & Workflow (baseline reference)

This is the business/role workflow baseline for SMSS. Every database table, API, permission, Angular menu, dashboard, and screen should map back to one of these responsibilities rather than being designed independently.

## 1. Overall hierarchy

```
                         SMSS SaaS
                            │
                     ┌──────┴──────┐
                     │             │
                 SUPER ADMIN   System Config
                     │
             ┌───────┴────────┐
             │                │
         SCHOOL A          SCHOOL B
             │                │
        School Admin     School Admin
             │
       ┌─────┼─────────┬──────────┐
       │     │         │          │
 Principal Teachers Accountant Admission
       │     │         │          │
       └─────┴─────────┴──────────┘
                    │
             Students / Guardians
```

## 2. Main Roles

| Role | Scope |
|---|---|
| Super Admin | Entire SaaS |
| School Admin | One school |
| Principal | One school — academic + administrative |
| Teacher | One school — teaching/academic |
| Accountant | One school — finance |
| Admission Staff | One school — admissions |
| HR/Employee Admin | One school — employees |
| Librarian | One school — library |
| Student | Own student account |
| Guardian/Parent | Linked student(s) |

Some of these can initially be implemented as permissions under SCHOOL_ADMIN or another role and split into dedicated roles later.

## 3. Super Admin workflow

The Super Admin manages the SaaS platform, not the day-to-day operation of an individual school.

```
Super Admin Login
       ↓
Super Admin Dashboard
       ↓
Manage Schools
       ├── Register School
       ├── View Schools
       ├── Edit School
       ├── Activate School
       ├── Deactivate School
       ├── Suspend School
       └── View School Details
```

### School registration

```
Super Admin
    ↓
Register School
    ↓
Enter School Information
    │
    ├── School Name
    ├── Short Name
    ├── School Code
    ├── School Type
    ├── School Level
    ├── Board
    ├── Establishment Year
    ├── PAN
    ├── GSTIN
    ├── Address
    ├── Country
    ├── State
    ├── District
    ├── City
    ├── Email
    ├── Mobile
    └── Website
    ↓
Select Subscription Plan
    ↓
Create School
    ↓
Generate school_id
    ↓
Create School Admin Login
    ↓
Generate Temporary Password
    ↓
Hash Password
    ↓
Create tb_users
    ↓
Assign SCHOOL_ADMIN Role
    ↓
School Registration Completed
```

Example: `school_id = sch2026001`. The Super Admin can then see: ABC Public School, School ID: sch2026001, Status: Active, Plan: Professional.

School registration now also auto-creates a TRIAL row in `tb_school_subscriptions` for the new school (see section 39) — registration and billing are no longer separate manual steps.

## 4. Super Admin — School Management

```
Schools
│
├── Active
├── Inactive
├── Suspended
├── Trial
├── Subscription Expired
└── Payment Due
```

Super Admin can: view school profile, edit school information, view subscription, change subscription plan, extend subscription, suspend/activate/deactivate school, reset School Admin credentials, view school usage (user/student/employee count), view subscription/payment status.

Super Admin should not normally perform daily school operations such as entering student attendance or marks.

## 5. School Admin workflow

School Admin is the primary operational administrator of a school.

```
School Admin Login
        ↓
School Dashboard
        ↓
School Setup
```

School Admin manages: School Profile, Academic Year, Classes, Sections, Subjects, Departments, Designations, Employees, Teachers, Students, Guardians, Admissions, Fees, Attendance, Timetable, Examinations, Homework, Notices, Calendar, Documents, Reports. Exact permission level can later be restricted depending on school configuration.

## 6. School initial setup

```
School Admin
      ↓
First Login
      ↓
Change Temporary Password
      ↓
School Setup Wizard
```

Recommended setup sequence: School Profile → Academic Year → Classes → Sections → Subjects → Departments → Designations → Employees → Teachers → **Fee Setup (Fee Types → Fee Structures → Fee Concessions)** → Admissions → Students → Guardians → Examination Configuration → Timetable.

Fee Setup is placed before Admissions/Students because Student Admission assigns a student to an existing Fee Structure — the structure must exist first. It only depends on Academic Year and Classes, both already earlier in this sequence, so it does not block on anything school-specific that hasn't been built yet. See section 27 for the full Fee Setup schema, section 28 for Student Fee Billing & Collection, section 29 for Employee Management (registration and login — Stage 1 complete), section 30 for Class-Teacher Assignment, section 31 for Attendance, section 32 for the Academic Calendar, section 33 for Teacher Timetable, section 34 for Leave Management, section 35 for Homework, section 36 for the Admission pipeline, section 37 for Internal Assessment/Class Tests, section 38 for Notice/Communication, and section 39 for the Super Admin's own Subscription & Billing layer — all twelve complete and deployed. Sections 40 and 41 (Student Dashboard, Teacher Dashboard) are read-only aggregate screens on top of existing modules, not new setup steps. Section 42 (Company Finance) is Stage 2 of section 39's Subscription & Billing — SMSS's own internal business layer, not a school setup step either. Section 43 (Super Admin Dashboard redesign) is a visual/data extension of the Super Admin's own platform-wide dashboard, also not a school setup step.

## 7. Principal workflow

Dashboard shows: Students, Teachers, Attendance, Admissions, Examinations, Academic Performance, Homework, Leave, Timetable, Notices, School Calendar.

**Academic:** manage academic year, monitor classes/subjects/teacher assignments, review student performance/examinations/report cards, monitor attendance/homework/timetable.
**Staff:** view employees, review teacher attendance, approve teacher leave (**built — section 34**, via `CanApproveLeave()`), monitor teacher workload, assign teachers where permitted. (Employee reads are currently School Admin only — see section 29 — so Principal's general employee visibility is not yet built, Leave being the one exception.)
**Students:** view students, monitor attendance, review academic performance and disciplinary/student notes, approve certain student actions. Principal can also decide admission applications (**built — section 36**, via `CanDecideAdmission()`), the first place "approve/reject" on a pipeline this formal exists for Principal outside Leave.
**Administration:** notices, school calendar, events, announcements, reports. Principal also has read-only access to the Fee Dashboard and class-wise fee report (section 28) — numbers only, no collection/void actions and no per-student Fees tab link. Principal can also create/edit/delete Academic Calendar events (section 32, `CanManageEvents`) — the first place Principal got a real write permission outside Fees' read-only case. Principal can also publish/edit/delete Notices (**built — section 38**, via `CanManageNotices()`) — only for notices they created themselves, or any notice if they're also School Admin. Principal now also has a dedicated dashboard (**section 41**) aggregating their own teaching-adjacent summary data.

Principal now has read-only access to the Monthly Attendance Report (section 31), but does not yet have timetable, homework, or internal-assessment read access (sections 33, 35, 37) — currently only the relevant class teacher/creator and School Admin can read those. Future work, following the same `CanViewFees`-style read-only pattern already established (section 25).

## 8. Teacher workflow

Dashboard shows: My Classes, My Subjects, Today's Timetable, Attendance, Homework, Examinations, Marks, Students, Leave, Notices.

**Classes:** view assigned classes/sections/subjects/students.

**Attendance:** `Select Class → Select Section → Select Date → Mark Attendance → Save`. **Built and deployed (section 31).** Only the section's current class teacher (section 30) may mark attendance for that section, once per day, same calendar day only — enforced server-side via `IClassTeacherService.IsClassTeacherAsync`, not just hidden in the UI for other teachers. Reachable from "Mark Attendance" in the Teacher/School Admin nav.

**My Timetable:** **Built and deployed (section 33).** A read-only weekly grid of the teacher's own periods across all sections they teach, at `/timetable/my` — self-only, 403 for anyone else's.

**Homework:** `Create Homework → Select Class → Select Section → Select Subject → Set Due Date → Publish`. **Built and deployed (section 35), v1 scope: publish and view only, no submission/review/marks.** A Teacher may only create homework for a class/section/subject they're currently timetabled to teach (section 33), and may only edit/delete homework they personally created — even another teacher eligible for the same section/subject can't touch it. At `/homework`.

**Examination:** view assigned examinations/schedule, enter marks, update marks before lock, view student performance, add remarks. (Formal Examination itself is not yet built — see section 16 — but its lighter-weight sibling, Internal Assessment/Class Tests, is: **built and deployed, section 37**. A Teacher may only record a test for a section/subject they're currently timetabled to teach, same eligibility rule as Homework, and may only edit/delete/re-score a test they personally created. At `/assessments`.)

**Leave:** `Apply Leave → Principal / Authorized Admin → Approve / Reject`. **Built and deployed (section 34).** At `/leave/my` — apply, cancel while still Pending, see your own request history. Approval is by School Admin or Principal, never the applicant themselves, even for a Principal's own leave.

**Notices:** read-only, no publish rights (Accountant and Admission Staff likewise). **Built and deployed (section 38)** — `/notices/my` shows notices targeted at the Teacher's STAFF or ALL tier, with an unread count in the topbar bell.

**My Students:** **Built and deployed.** `/my-students` — a Teacher's own section roster and student profiles, via two new self-scoped endpoints (`GET /api/Student/my-class`, `GET /api/Student/my-class/{id}`) rather than widening the existing broad Student reads. Default scope: sections where the Teacher is the active class teacher (section 30), flagged and listed first, plus any section they're timetabled to teach a subject in (section 33). The profile view reuses the existing student-profile component in a restricted mode — no Fees tab, photo change, Create Login, or Aadhaar row; the list likewise omits fee/login/contact/Aadhaar fields. A real bug was caught and fixed during this build: the profile's tab state was being set before the route bound the restricted flag, which would have briefly opened the Fees tab and called fee endpoints for a Teacher caller before the restriction applied — now the tab state is derived, not pre-set. **A known, deliberately untouched gap**: the older `GET /api/Student/{schoolId}` and `.../{studentId}` reads are still open to any Teacher for any student in the school (including masked Aadhaar and the login id) — this predates My Students and wasn't closed as part of this build, consistent with section 25's note that scoping Teacher down to "their own students" project-wide is still deferred, not a gap in this specific feature.

**My Profile:** **Built and deployed.** `/my-profile`, linked from the topbar user menu — Teacher (and Principal, Accountant, Admission Staff) can now view their own employee record, via a new self-only `GET /api/Employee/me` (same self-only pattern as Timetable's `/my`, Class-Teacher's `/check`) rather than widening Employee's still-School-Admin-only reads (section 29). A School Admin login gets 404 (no employee record to show), Student/Guardian get 403. Read-only for now — no self-edit of contact info was added; `PUT /api/Employee/{id}` can't be safely reused for this since it also carries designation/department/employment-status, and a narrower self-contact-edit endpoint is deferred until actually needed.

**Dashboard:** **Built and deployed (section 41).** A summary landing page aggregating class-teacher-of, subjects taught, total students, a private fee-pending count, and today's present/absent counts — reusing existing module services rather than new tables. Extended since to add upcoming Academic Calendar events and recent Notices (section 41).

## 9. Accountant workflow

Dashboard modules:
```
Fees
├── Fee Structure
├── Student Fees
├── Fee Collection
├── Receipts
├── Pending Fees
├── Discounts
├── Concessions
└── Reports

Finance
├── Income
├── Expenses
├── Transactions
├── Ledger
├── Bank
└── Reports
```

**Fee collection workflow:** `Student → Fee Due → Accountant → Collect Payment → Record Transaction → Generate Receipt → Update Student Fee Balance`, via the student's Fees tab (`/students/:id`), the only place in the app that collects or voids a payment.

See section 28 for the full schema and screens behind this workflow (`tb_fee_payments`, `tb_fee_payment_allocations`, `tb_student_fee_dues`, Fee Dashboard, class-wise report) — this module is now complete, including server-side role checks.

**Accountant's access, precisely:** Accountant can open a student record, but sees only the header (name, admission number, status, class/section) and the Fees tab — no Profile tab, no photo actions, no student login creation. They reach a student via Fees → Class-wise Report → the "Fees" link on each row (there is no general student list for Accountant — not needed, since the class report covers it). On the Fees tab they can Collect Payment, Void Payment, and view/print receipts — but **cannot** change what a student is billed (assign/change fee structure, add/remove a concession, change a fee item's frequency or opt-out) — that is School Admin only (`CanConfigureFees`, section 25), enforced server-side as well as hidden in the UI, since a bad concession is effectively a cash decision. Accountant has no role in the Admission pipeline (section 36) — fee structure assignment at admission happens automatically when School Admin/Principal confirms an application, not through a separate Accountant step. Accountant has no access to the Subscription & Billing module (section 39) — that is Super Admin's own business layer, a different thing entirely from a school's internal Fees module.

Accountant should not be able to modify academic marks, attendance, or student academic records unless explicitly authorized.

## 10. Admission Staff workflow

```
Application → Document Collection → Application Review → Admission Decision
→ Admission Approval → Confirm Admission (creates Student + assigns Fee Structure)
```

**Built and deployed — see section 36 for the full schema, decisions, and build status.** A real admission pipeline already existed in the codebase before this round of work (application intake, review, approve/reject, a Confirm step that creates the student and assigns a fee structure) — this doc previously and incorrectly said the module wasn't built at all. What this round of work added on top of the existing pipeline: a real `ADMISSION_STAFF` role with its own login (previously only School Admin could touch admissions), a two-tier authorization split (`CanManageApplications()` for day-to-day intake/review vs `CanDecideAdmission()` for the actual approve/reject, so Admission Staff can run the pipeline but not make the final call), a dedicated application-documents table, and a closed security gap where any logged-in user of the school — not just staff — could previously approve, reject, or confirm an application.

No Enquiry/lead-tracking stage exists (deliberately out of scope, a lighter CRM-style feature of its own). There is no applicant/guardian self-service application form — staff enter everything on the applicant's behalf.

## 11. HR / Employee Admin workflow

```
Employee Management
│
├── Employee Registration
├── Employee Profile
├── Department
├── Designation
├── Joining Details
├── Documents
├── Employment Status
├── Attendance
├── Leave
└── Salary/Payroll
```

HR/Admin can manage employee information. Principal can view/manage relevant staff information according to permissions (not yet built — see section 29).

See section 29 for the full Employee Management schema and build status: registration, designation/department, documents, employment status, and login creation are built and deployed. Employee **Leave** (apply/approve/reject, section 34) is also now built and deployed — see section 34, not this section, for its schema. The Employee login allow-list now includes `ADMISSION_STAFF` alongside `SCHOOL_ADMIN`/`PRINCIPAL`/`TEACHER`/`ACCOUNTANT` (section 36). Employee Attendance (staff clocking in/out — distinct from the student-facing Attendance in section 31) and Salary/Payroll shown above are still future modules, not yet designed — these are distinct from the Super Admin's own Subscription & Billing layer (section 39), which bills schools, not a school's own staff. Don't conflate Employee Attendance (not built) with Student Attendance (section 31, built), and don't conflate a future school-level payroll module with Subscription & Billing.

## 12. Librarian workflow (if Library Management enabled)

Manage books, authors, publishers, categories, book copies; issue/return/renew books; track overdue books; manage fines; view student/teacher borrowing history; generate reports.

## 13. Student workflow

Self-service portal. Student can view: My Profile, My Attendance, My Timetable, My Subjects, My Homework, My Exams, My Marks, My Report Cards, My Fees, My Notices, My Calendar, My Documents. Student generally cannot modify academic records.

Student-facing attendance and timetable viewing are now built as part of the Student Dashboard (section 40) rather than as standalone screens — see that section for scope. The Academic Calendar (section 32) is visible to Student today — every role reads the same calendar, no targeting yet. **My Homework (section 35) is also built and live for Student** — a read-only list of homework assigned to their own current section, soonest due first. **My Results (section 37) is likewise built and live** — a read-only list of a student's own Internal Assessment/Class Test marks, most recent test first, with no average, rank, or comparison to classmates. **My Notices (section 38) is also built and live** — `/notices/my` shows notices targeted at the Student's STUDENTS_GUARDIANS or ALL tier, with the same topbar unread bell every role gets. **The Student Dashboard (section 40) is built and live** — a single landing page aggregating attendance summary, today's timetable, recent results, upcoming homework, and own-leave-request history into one screen, reusing the existing module endpoints plus two new narrow ones (`Timetable/student/my`, `StudentLeave/my`). **My Profile** (read-only, via the self-only `GET /api/Student/me`) and **My Leave** (apply, cancel while Pending, see own history) are now built — see sections 34 and 46; a class teacher or School Admin can still record leave on the student's behalf. My Fees, My Exams and My Report Cards are still not built. A Student login has no access at all to any other student's record — see section 36's student-endpoint hardening note — which closed a real gap rather than changing any intended behavior.

## 14. Guardian/Parent workflow

```
Guardian Login → Guardian Dashboard → Select Child
```

If a guardian has two children, they switch between Child 1 / Child 2. Guardian can view: student profile, attendance, homework, examination schedule, marks, report cards, fees, fee receipts, notices, school calendar, teacher communication where enabled.

Guardian login itself is not yet built (only Student and Employee/Teacher logins exist so far). Not yet scoped. One piece is already forward-compatible, though: Notices' (section 38) audience-resolution logic recognizes a Guardian login type the moment it exists, with no code change needed to light up Guardian's view of STUDENTS_GUARDIANS-tier notices.

## 15. Attendance workflow

**Teacher:** `My Class → Date → Mark Attendance → Submit`
**Principal/Admin:** view attendance class-wise, student-wise, date-wise, monthly.
**Guardian:** view child attendance.

**Built and deployed — see section 31 for the full schema, decisions, and build status.** The Teacher row above is live exactly as described: class-teacher-only, once per section per day, same-day resubmit allowed, locked after that (School Admin can still correct or backfill, with a required reason, audited). The monthly view in the Principal/Admin row is now built (**Attendance Report**, section 31) for School Admin, Principal (read-only) and a class teacher for their own section. A dedicated "who hasn't marked" admin screen is still not built (the report does show working days with nothing marked), and Guardian has no attendance access (no login yet, sections 13, 14). Student can now see their own attendance summary via the Student Dashboard (section 40).

## 16. Examination workflow

```
School Admin / Principal → Create Examination → Create Exam Schedule → Assign Subjects
→ Assign Teachers → Publish Schedule → Teacher → Enter Marks → Review / Lock
→ Generate Result → Generate Report Card → Student / Guardian → View Result
```

**Built in stages; the full design, schema, calculation rules, decisions and status log are in the project doc `claude/exam-report-card-design.md` (sections 11 to 17 there), which is the source of truth for this module.** Done so far, all local commits not yet pushed: Stage 1 setup (grade scales, report schemes with presets and clone, terms, exams, subject matrix, skills, activity areas, schedule); student Excel import; Stage 2 marks entry (grid with version-token concurrency, Excel upload, submit/accept/reopen, class-teacher inputs, term-section lock with audit); Stage 3 results and publishing (pure calculation engine with fixtures, versioned immutable publications, Student My Report Card, Term Spread design); Stage 5a settings and branding, per-subject remarks, Classic Card and Minimal designs, cover and rules pages, bulk PDF. Stage 5b (skill-grid, playful-report and board-style designs, GRADES-mode demo data, optional photo) is next. **Role decisions:** School Admin configures, locks and publishes; Principal is read-only (this supersedes the early role matrix that let Principal "Manage" examinations); class teacher and eligible subject teachers enter marks; a Student sees only their own published cards. A lighter-weight Internal Assessment / Class Test module (separate, doesn't affect final results) is built and deployed — see section 37.

## 17. Homework workflow

```
Teacher → Create Homework → Select Class / Section / Subject → Publish
→ Student → View Homework → Submit Homework → Teacher → Review Submission → Feedback / Marks
```

**Built and deployed — see section 35 for the full schema, decisions, and build status, with one deliberate scope cut.** Only the first row is built: Teacher (or School Admin) creates homework for a class/section/subject with a due date and optional attachment, and Student reads it for their own section. The second half of the diagram — student submission, teacher review, feedback, and marks — is explicitly **not** built in v1; it was scoped out up front as a materially bigger addition (a new submission table, file-upload-from-Student handling, and the first truly interactive Student screen in the app) and deferred rather than attempted alongside the simpler publish-and-view flow.

## 18. Leave workflow

**Teacher/Employee:** `Apply Leave → Principal / Authorized Admin → Review → Approve / Reject`
**Student:** `Student/Guardian → Leave Request → Class Teacher / Authorized Staff → Approve / Reject`

**Built and deployed — see section 34 for the full schema, decisions, and build status.** Both rows are live largely as described, with two scoping notes: no leave-quota/balance tracking (pure request/approve/reject, decided deliberately simple for v1), and Student leave, which is now self-service: a Student applies for, and cancels while still Pending, their own requests from My Leave, and the class teacher of their section or School Admin approves or rejects (Guardian login still doesn't exist, section 14). A class teacher or School Admin can still record leave on a student's behalf. See section 34.

## 19. Timetable workflow

```
School Admin / Principal → Configure (Classes, Sections, Subjects, Teachers, Periods)
→ Create Timetable → Publish → Teacher / Student → View Timetable
```

**Built and deployed — see section 33 for the full schema, decisions, and build status.** School Admin configures the period/bell schedule and assigns subject+teacher+room per class/section/day/period; a Teacher reads their own weekly grid at `/timetable/my`. A Student can now read their own section's weekly grid too, via a new narrow endpoint built for the Student Dashboard (section 40) rather than a standalone timetable screen. Principal and Guardian read access is not yet built (same conservative-by-default pattern as Attendance, section 31) — endpoints exist, screens don't yet.

## 20. Notice / Communication workflow

Authorized users: School Admin, Principal — can publish notices for their school.

```
Principal / School Admin → Create Notice → Target (ALL / STAFF / STUDENTS_GUARDIANS) → Publish → School-wide read list + unread bell
```

**Built and deployed — see section 38 for the full schema, decisions, and build status.** v1 scope is deliberately narrower than the original sketch above the diagram: audience targeting is three broad tiers (ALL / STAFF / STUDENTS_GUARDIANS), not down to a specific class or section — the Academic Calendar (section 32) raised this exact granularity question first and also deferred it, so both modules currently share the same simpler shape. No automatic fee-due or absent-today alerts — that idea from this section's original draft needs background-job/scheduler infrastructure the project has never needed before, and was explicitly scoped out as separate future work, not bundled into this build (the same scheduler-avoidance call was made again, independently, for Subscription & Billing's invoicing — section 39). In-app only, no email delivery. A Super Admin platform-wide notice tier (mentioned in the original authorized-users line) is also out of scope — a different audience/purpose than a single school's notices, not part of this module.

## 21. School Calendar

School Admin/Principal can manage: Academic Events, Holidays, Exams, Parent Meetings, School Events, Activities, Important Dates. Users view events according to their permissions.

**Built and deployed — see section 32 for the full schema, decisions, and build status.** School Admin and Principal can create/edit/delete events; every role in the school reads the same calendar (no audience targeting in v1 — every event is visible to everyone). Note: Attendance's "who hasn't marked" list (section 31) still has no concept of holidays/non-working days — it will list every calendar day including Sundays and school holidays until that gets explicitly wired to this calendar.

## 22. Student Transfer / SLC / TC

```
Student → Request Transfer / Leaving → Verify Fees → Verify Documents
→ Academic Verification → Generate SLC / TC → Student Status Updated
```
Authorized by School Admin/Principal. Not yet built.

## 23. Finance workflow

```
School → Fee Structure → Student Fee Assignment → Fee Due → Payment → Receipt
→ Transaction → Ledger → Financial Reports
```

Other income: `Other Income → Transaction → Ledger`
Expenses: `Expense → Approval → Payment → Transaction → Ledger`

See section 28 for the full Fee Due / Payment / Receipt / Dashboard / Reports schema — this module is complete. Ledger/Other Income/Expenses are a separate future module, not yet designed (now explicitly Stage 2 of the Super Admin's own business layer — see section 39's closing note). Refunds of actual money paid out are also part of that future module — voiding a payment (section 28) only reverses the fee-due bookkeeping, it does not track or move cash. This entire section is about a school's own internal finances, distinct from the Super Admin's platform-level Subscription & Billing (section 39), which bills schools for using SMSS itself.

## 24. Role responsibility summary

| Module | Super Admin | School Admin | Principal | Teacher | Accountant | Admission | Student | Guardian |
|---|---|---|---|---|---|---|---|---|
| SaaS Management | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| School Registration | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Subscription & Billing | Manage | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| School Profile | Manage | Manage | View/Manage* | View | View | View | View | View |
| Academic Setup | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Employee Management | ❌ | Manage | ❌† | ❌ | ❌ | ❌ | ❌ | ❌ |
| Class-Teacher Assignment | ❌ | Manage | ❌ | View own (via check) | ❌ | ❌ | ❌ | ❌ |
| Student Management | ❌ | ✅ | ✅ | Assigned Students | View | ❌ | Own | Child |
| Admissions | ❌ | Manage/Decide†† | Manage/Decide†† | ❌ | ❌ | Manage†† | ❌ | ❌ |
| Attendance | Manage/Correct‡ | Manage/Correct‡ | Report (read-only)‡ | Mark (class teacher only) + Report for own section‡ | ❌ | ❌ | View own‡ | ❌‡ |
| Timetable | Manage§ | Manage§ | ❌§ | View own§ | ❌ | ❌ | View own§ | ❌§ |
| School Calendar | Manage | Manage | Manage | View | View | View | View | View |
| Examinations | ❌ | Manage | Manage | Enter Marks | ❌ | ❌ | View | View |
| Homework | ❌ | Manage‖ | ❌‖ | Create/Manage own‖ | ❌ | ❌ | View own section‖ | ❌‖ |
| Internal Assessment | ❌ | Manage‡‡ | ❌‡‡ | Create/Manage own‡‡ | ❌ | ❌ | View own‡‡ | ❌‡‡ |
| Leave | ❌ | Apply/Approve¶ | Apply/Approve¶ | Apply/Cancel own | Apply/Cancel own | ❌ | Apply/Cancel own¶ | ❌ |
| Fees | Subscription | Manage | View | ❌ | Collect/Void | View | View | Pay/View |
| Finance | SaaS Billing | Manage | View | ❌ | Manage | ❌ | ❌ | ❌ |
| Library | ❌ | Manage | View | Borrow | ❌ | ❌ | Borrow | View |
| Notices | ❌§§ | Manage§§ | Manage own§§ | View (tier)§§ | View (tier)§§ | View (tier)§§ | View (tier)§§ | View (tier)§§ |
| Student ID Card | ❌ | Print (section 45) | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Dashboards | SaaS stats‖‖ | Summary‖‖ | Summary‖‖ | Summary‖‖ | ❌ | ❌ | Summary‖‖ | ❌ |
| Reports | SaaS | School | Academic | Own Classes | Finance | Admission | Own | Child |


\* Exact permissions should be configurable through RBAC. Fees row for Accountant: "Collect/Void" (not "Manage") — collecting/voiding payments is Accountant's job, but configuring what's billed (fee types, structures, concessions, a student's fee items) is School Admin only. See section 28.
† Employee Management row currently reads ❌ for every non-School-Admin role because all employee endpoints, including reads, are School Admin only as a conservative starting point (section 29) — this row (Principal in particular) is expected to loosen once that's revisited, not a permanent design choice.
‡ Attendance (section 31) is live, but only Teacher (class-teacher-only, mark/same-day-edit) and School Admin (full read, correct, backfill) have full access today — Super Admin's row shown as Manage/Correct reflects that a Super Admin impersonating/configuring at the school level has the same reach as School Admin, not a separate superadmin-specific screen. Student can now view their own attendance summary (read-only) through the Student Dashboard (section 40). Principal can now read the Monthly Attendance Report (section 31) — read-only, no mark or correct — and a class teacher can read it for their own section; Guardian remains ❌ (no Guardian login yet, section 14).
§ Timetable (section 33) is live. School Admin (full manage, including the period/bell-schedule setup) and Teacher (their own grid, self-only) have access today. Student can now read their own section's weekly grid (read-only) via a dashboard-feeding endpoint (section 40). Principal and Guardian are ❌ for now, same reasoning as the Attendance footnote above — endpoints exist, screens don't yet.
¶ Leave (section 34) is live. Employee leave: any employee with a login applies for themselves and can cancel their own still-Pending request; School Admin or Principal approve/reject (never the applicant, even a Principal approving their own). Student leave: a Student applies for, and cancels while still Pending, their own requests from My Leave (section 34); a class teacher or School Admin can still record one on the student's behalf; approval is by the class teacher of the student's section or School Admin. Accountant and Guardian have no access (Guardian login doesn't exist yet, Accountant was never in scope for leave).
‖ Homework (section 35) is live, v1 scope (publish + view, no submission). School Admin can create/edit/delete homework for any Active section/subject (subject must still be mapped to the class via Class-Subject Mapping — enforced for School Admin too, not just Teacher). A Teacher can create homework only for a section/subject they're currently timetabled to teach, and can edit/delete only homework they personally created — not another teacher's, even for the same section/subject. Student reads only their own current section's homework, read-only, across all subjects. Principal, Accountant, Admission and Guardian all have ❌ — not built yet (Guardian login doesn't exist at all; Principal/Accountant weren't in this module's scope, consistent with the conservative default most recent modules have shipped with).
†† Admissions (section 36) is live (it already existed — this is not a new module, see section 10). `CanManageApplications()` (School Admin, Principal, Admission Staff) covers intake, document collection, and review. `CanDecideAdmission()` (School Admin, Principal only — not Admission Staff) covers the final Approve/Reject and the Confirm Admission step that creates the student and assigns a fee structure. Student Management's row is now ❌ for Admission Staff specifically because a real gap was closed this round: student-creation endpoints previously had no role check at all beyond same-school, so this table's earlier "✅" for Admission under Student Management reflected an unintentional hole, not a design choice — Admission Staff's actual job is the application pipeline, not general student-record management.
‡‡ Internal Assessment/Class Tests (section 37) is live, built as a direct sibling of Homework and reusing its shape. `CanManageAssessments()` = School Admin or an eligible Teacher — eligibility requires an Active Timetable slot for that section+subject; School Admin bypasses the timetable check but not Class-Subject Mapping. Only the creating teacher or School Admin can edit/delete/re-submit a test's marks — not another eligible teacher. Student reads only their own marks across all subjects, with no average, rank, or classmate comparison in the payload. Principal, Accountant, Admission, and Guardian all have ❌ — not built yet, same conservative default Homework shipped with.
§§ Notices (section 38) is live, replacing the earlier placeholder row (which had generically assumed a platform-wide Super Admin tier and a broad "Publish" right for Principal — neither matches what was actually built). `CanManageNotices()` = School Admin or Principal; ownership is stricter than eligibility, same pattern as Homework/Assessments — only the creating Principal, or School Admin regardless of creator, can edit/delete a notice, so Principal's cell reads "Manage own" rather than a flat "Manage." Every other role gets "View (tier)" — `/notices/my` strictly filtered to whichever of ALL/STAFF/STUDENTS_GUARDIANS matches that login, with an unread count in the topbar bell. Super Admin is ❌ here because the platform-wide notice tier the original section 20 sketch implied was explicitly scoped out — this module is single-school only.
‖‖ Dashboards: Student (section 40) and Teacher (section 41) each get a single aggregate landing page built from their own module's existing data, with no new tables. The Super Admin's own platform-wide dashboard started as the stats-only Subscription & Billing dashboard (section 39) and was substantially redesigned and extended in section 43 — now a richer aggregate composing Schools, Subscriptions, Company Finance (section 42), and Payments data into one screen, following the same dashboard-as-aggregate-endpoint pattern. School Admin now also has one (section 44), same pattern, no new tables. Principal and Accountant have no dedicated aggregate dashboard of this kind yet.

## 25. Most important RBAC principle

Do **not** implement permissions as `if role == Principal` throughout the code. Instead:

```
User → Role → Permissions → Resource / Action
```

Example:
```
PRINCIPAL
    ↓
STUDENT_VIEW, STUDENT_EDIT, ATTENDANCE_VIEW, EXAM_VIEW, EXAM_MANAGE,
REPORT_CARD_VIEW, TEACHER_VIEW, LEAVE_APPROVE, NOTICE_CREATE

TEACHER
    ↓
STUDENT_VIEW_ASSIGNED, ATTENDANCE_MARK, HOMEWORK_CREATE,
HOMEWORK_REVIEW, EXAM_MARKS_ENTER, LEAVE_APPLY
```

This is far more flexible than hard-coding permissions directly into roles.

**Known current gap:** there is no real permission system yet — role checks in code currently test role **names** directly rather than resolving permissions, and parts of the project still have no server-side role checks at all (Admissions did, until section 36 closed it — a reminder that this gap is real and worth checking for, not just a theoretical risk). This is an accepted stopgap, consistent project-wide, to be replaced once `lut_roles`/`tb_user_roles` grows real permission mapping. Do not treat each new instance of this pattern as a fresh decision — it matches existing practice. **A project-wide RBAC pass is explicitly deferred as separate future work, not bundled into any single feature** — but when work on a module surfaces a concrete, exploitable gap in that module (as Fees' payment-recording endpoint did, Admissions' student-creation endpoints did, and the Teacher Dashboard build did for three Fee endpoints — section 41), closing it immediately has been the consistent call, not deferring it with the rest.

**Also project-wide now:** `[Authorize(Roles = ...)]` attributes are commented out across the API (a leftover from early development, predating real login). Where a module needs an actual role check today, it's done with an in-controller claim check instead (e.g. Employee's `IsSchoolAdmin`) rather than the attribute. Don't assume the attribute is enforcing anything anywhere in this codebase until this is revisited.

**Also project-wide now:** first-login enforcement is a genuine server-side check, not just a client guard. `FirstLoginEnforcementMiddleware` reads `tb_users.is_first_login` live (no caching, no token claim — can't be forged or go stale) on every authenticated request and returns 403 "Password change required..." except for `/Auth/change-password`, `/Auth/me`, `/Auth/refresh`, `/Auth/logout`. Covers every account type on a temporary password, including School Admin right after school registration. This closed a real gap: previously only the Angular route guard blocked a first-login user, so a valid token could hit any endpoint directly while bypassing the browser.

The Fees module (section 28) is the first place view/manage/configure distinctions were needed, and all of them were done as small role-name helpers rather than a generic framework:
- `CanManageFees()` — School Admin, Accountant. Payment recording and voiding only.
- `CanViewFees()` — School Admin, Accountant, Principal. Fee Dashboard and class-wise report; responses carry a `canManage` flag so the frontend hides manage-only actions (class-report button, per-student Fees link, CSV export) for a view-only caller (Principal).
- `CanConfigureFees()` — School Admin only. Every write on fee types, fee structures/details, fee concessions, and a student's fee items (frequency, opt-out, structure/concession assignment). Deliberately narrower than `CanManageFees` — Accountant can collect/void money but cannot change what's owed; this is enforced server-side, not just hidden in the UI.

This three-helper pattern (manage vs. view vs. configure, named for what they actually gate) is the template to reuse if another module needs a similar split, rather than inventing new helpers per module or building a generic permission framework prematurely. Employee Management (section 29), Class-Teacher Assignment (section 30), and Attendance (section 31) all currently use a single `IsSchoolAdmin` check (plus, for Class-Teacher and Attendance, a narrow self-only exception for Teacher callers on their own section) rather than this three-way pattern. The Academic Calendar (section 32) introduced `CanManageEvents()` (School Admin + Principal) since Principal needed a real write permission for the first time outside Fees' read-only case. Timetable (section 33) went back to the single-`IsSchoolAdmin`-plus-self-only-Teacher-read pattern. Leave Management (section 34) introduced `CanApproveLeave()` (School Admin + Principal, same shape as `CanManageEvents`) for employee leave decisions, plus a self-only block (nobody, including a Principal, can decide their own leave request) and reuses `IClassTeacherService.IsClassTeacherAsync` (section 30) to gate student-leave decisions by the student's current class teacher. Homework (section 35) introduced `CanManageHomework()` (School Admin or Teacher, same shape as `CanManageEvents()`), layered with an eligibility check (`ITimetableService.IsTeachingSectionSubjectAsync`, reusing Timetable data rather than a new mapping table) and an ownership check (only the creating teacher, not any eligible one, can edit/delete). The Admission pipeline (section 36) introduced the project's first explicit two-tier split on a single module in this style: `CanManageApplications()` (School Admin, Principal, Admission Staff) vs `CanDecideAdmission()` (School Admin, Principal only) — Admission Staff can run the whole intake/review flow but never the final decision, mirroring how Leave already keeps "apply" and "decide" as separate powers. Internal Assessment/Class Tests (section 37) introduced `CanManageAssessments()`, identical in shape to `CanManageHomework()` and reusing the same eligibility (Timetable slot) and ownership (creator-or-admin-only) layering rather than inventing a new pattern. Notice/Communication (section 38) introduced `CanManageNotices()` (School Admin + Principal, same shape as `CanManageEvents()`), with the same ownership-stricter-than-eligibility rule Homework and Assessments use (a different Principal who didn't create a notice gets 403, School Admin can act on any). Subscription & Billing (section 39) introduced the project's first helper gating a Super-Admin-exclusive module (`IsSuperAdmin`-style check) rather than a school-scoped one — every endpoint in that module is Super Admin only, with no view/manage split needed since there's only one tier of user who can reach it at all. Revisit any of these if/when Principal gets broader employee, class-teacher, attendance, timetable, or homework visibility.

## 26. Final high-level workflow

```
                    SUPER ADMIN
                         │
                         ↓
                  Register School
                         │
                         ↓
                  Create School
                         │
                         ↓
                Create School Admin
                         │
                         ↓
                 SCHOOL ADMIN LOGIN
                         │
          ┌──────────────┼──────────────┐
          ↓              ↓              ↓
      School Setup   User Setup    Academic Setup
          │              │              │
          └──────────────┼──────────────┘
                         ↓
                    PRINCIPAL
                         │
          ┌──────────────┼──────────────┐
          ↓              ↓              ↓
       Teachers       Students       Operations
          │              │              │
          ↓              ↓              ↓
     Attendance      Admissions      Timetable
     Homework        Guardians       Exams
     Marks            Fees           Notices
          │              │              │
          └──────────────┼──────────────┘
                         ↓
                 STUDENT / GUARDIAN
                         │
                         ↓
              Self-Service Portal
```

## 27. Fee Setup module (school-owned, per class / per academic year)

Mirrors School Setup: a sequence of fee masters the School Admin configures once per school, then reuses when students are admitted. All tables are school-owned (carry `school_id`, not global `lut_` masters) because fee types, amounts, and concessions vary school to school.

Setup sequence: **Fee Types → Fee Structures (per Class + Academic Year) → Fee Concessions/Discounts**. Depends only on Academic Year and Class masters — does not depend on the Student module, so it was built and tested before Students/Admissions existed. Status: **complete** (Fee Types, Fee Structures, Fee Concessions all built and tested, backend + Angular UI; all writes are now `CanConfigureFees`-gated, School Admin only — see section 25).

### `tb_fee_types` (school-owned master)
- `fee_type_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `fee_type_name` VARCHAR(100)
- `fee_type_code` VARCHAR(30)
- `description` TEXT
- `is_optional` BOOLEAN default false — marks fee heads that can be individually included/excluded per student at admission (e.g. Transport, Hostel). Non-optional heads (e.g. Tuition, Admission Fee) are always applied and don't show an include/exclude toggle on the admission form. Enforced server-side too: a request trying to switch off a non-optional head at admission is ignored, and `PUT fee-items` on a non-optional head returns 400.
- `isactive` BOOLEAN
- `created_at` / `updated_at` TIMESTAMPTZ
- Unique: `(school_id, fee_type_code)`

Each school seeds/edits its own fee types (Tuition, Admission, Annual, Exam, Transport, Library, Computer, Sports, Hostel, Other, etc.) — not a shared global lookup, since schools name and structure these differently.

### `lut_fee_frequency` (global lookup, small/fixed list)
- `frequency_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `frequency_name` VARCHAR(50) — One Time, Monthly, Quarterly, Half-Yearly, Annual
- `frequency_code` VARCHAR(30)
- `isactive` BOOLEAN — **note:** this column is spelled `isactive` here, a legacy naming inconsistency from when the Fee module was first built. Every lookup table built since (`lut_gender`, `lut_employment_status`, `lut_attendance_status`, `lut_event_category` — sections 29, 31, 32) uses `is_active` instead, which is now the standard going forward. Not worth a breaking migration to fix retroactively on this one table.

### `tb_fee_structures` (header — one per Class per Academic Year per School)
- `fee_structure_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `academic_year_id` BIGINT FK → tb_academic_years
- `class_id` BIGINT FK → tb_classes
- `structure_name` VARCHAR(150)
- `isactive` BOOLEAN
- `created_at` / `updated_at`
- Unique: `(school_id, academic_year_id, class_id)`

### `tb_fee_structure_details` (line items within a structure)
- `fee_structure_detail_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `fee_structure_id` BIGINT FK → tb_fee_structures (cascade delete)
- `fee_type_id` BIGINT FK → tb_fee_types
- `frequency_id` BIGINT FK → lut_fee_frequency
- `amount` NUMERIC(12,2)
- `due_day` SMALLINT — default day-of-month this fee head is due for recurring frequencies (e.g. 10 = "10th of every month"); built as an input per row in the Fee Structures builder, enabled/required only for Monthly/Quarterly/Half-Yearly rows. See section 28 for how this drives due-date generation and what happens when it changes. A legacy recurring line with no due_day set falls back to the 1st of the month.
- `created_at` / `updated_at`
- Unique: `(fee_structure_id, fee_type_id)`

### `tb_fee_concessions` (school-owned discount/concession master)
- `concession_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `concession_name` VARCHAR(100) — e.g. Sibling Discount, Staff Ward, Merit Scholarship, EWS
- `concession_code` VARCHAR(30)
- `concession_type` VARCHAR(20) — `PERCENTAGE` or `FIXED`
- `value` NUMERIC(10,2)
- `applicable_fee_type_id` BIGINT NULL FK → tb_fee_types (NULL = applies to the whole structure, not just one fee head)
- `isactive` BOOLEAN
- `created_at` / `updated_at`

### Student-level linkage (built, see section 28 for the full billing/payment layer on top)
- `tb_student_fee_structure` — links a student to a fee structure: `student_id`, `fee_structure_id`, `school_id`, `academic_year_id`. Built and working; auto-assigned at admission based on class + academic year, with manual assignment/reassignment as fallback (School Admin only).
- `tb_student_fee_concessions` — per-student concessions applied (many-to-many): `student_id`, `concession_id`, `approved_by`, `remarks`. Built and working (School Admin only).

**Note on `student_id` type:** `tb_students.student_id` is `VARCHAR(20)` (a business-generated identifier, same pattern as `tb_schools.school_id`), not `BIGINT` as originally assumed when this section was first drafted. Every FK to `tb_students` below in section 28 uses `VARCHAR(20)` — corrected to match the real schema.

## 28. Student Fee Billing & Collection (per-student items, installments, payments, dashboard, reports) — MODULE COMPLETE

This is the layer that turns a class-level Fee Structure into actual per-student amounts owed, due dates, recorded payments, and the dashboard/reports built on top — what section 9 (Accountant workflow) and section 23 (Finance workflow) actually run on. `tb_student_fee_structure` (section 27) only says which structure governs a student; it does not say what frequency the student chose for each fee head, whether an optional fee applies to them, what's actually been paid, or what's overdue. These tables add that.

Requirements this satisfies: fee configuration at admission (per-student frequency choice and optional-fee opt-in/out), fee status in the student list (Paid/Partially Paid/Pending/Overdue/Not Set with amounts, filterable), configurable monthly due dates per fee head, automatic overdue detection that recalculates cleanly when a due date changes, and a fee dashboard with reports. Payment history is authoritative — status is always derived from recorded `tb_fee_payments`/`tb_fee_payment_allocations` rows, never a manually settable flag.

### `tb_student_fee_items` (per-student resolved billing lines)
- `student_fee_item_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `student_id` VARCHAR(20) FK → tb_students
- `school_id` VARCHAR(100) FK → tb_schools
- `academic_year_id` BIGINT FK → tb_academic_years
- `fee_type_id` BIGINT FK → tb_fee_types
- `frequency_id` BIGINT FK → lut_fee_frequency — the frequency **this student** chose for this fee head (e.g. a parent may choose to pay tuition quarterly even though another student in the same class pays monthly); seeded from the fee structure's default but independently stored and editable per student (School Admin only — `CanConfigureFees`). Allowed frequencies: One Time/Annual lines stay fixed; Monthly/Quarterly/Half-Yearly lines can be paid Monthly, Quarterly, Half-Yearly, or Annual (student's choice).
- `base_amount` NUMERIC(12,2) — the **per-period** amount from the fee structure (e.g. ₹2,500/month). The year total for an item is `net_amount × periods-per-year-at-the-structure's-default-frequency`, then re-split across whatever frequency the student actually chose — so a student paying quarterly pays the full proportional share (e.g. ₹7,500/quarter for a ₹2,500/month line), never a fraction of the annual total.
- `concession_amount` NUMERIC(12,2) default 0 — resolved from any applicable `tb_student_fee_concessions`
- `net_amount` NUMERIC(12,2) — `base_amount - concession_amount`, the resolved per-period billed amount
- `is_applicable` BOOLEAN — lets an optional fee head (`tb_fee_types.is_optional = true`) be toggled on/off per student without deleting the row or losing history. Included on the admission form only for fee types marked optional; **defaults to unticked (opt-in)**, including when an API caller omits it, so a forgotten tick never silently bills an unwanted fee.
- `isactive` BOOLEAN
- `created_at` / `updated_at`
- Unique: `(student_id, academic_year_id, fee_type_id)`

Seeded from `tb_fee_structure_details` for the student's class at admission time (one row per applicable fee head), with frequency and applicability editable per student afterward from the Fees tab (School Admin only). Re-synced automatically whenever the underlying fee structure, a concession, or the item itself changes.

### `tb_student_fee_dues` (generated installments)
- `fee_due_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `student_fee_item_id` BIGINT FK → tb_student_fee_items (cascade delete)
- `student_id` VARCHAR(20) FK → tb_students (denormalized for fast list/dashboard queries without a join)
- `school_id` VARCHAR(100) FK → tb_schools
- `due_date` DATE
- `amount_due` NUMERIC(12,2)
- `amount_paid` NUMERIC(12,2) default 0 — a cached running total, kept in sync transactionally whenever a `tb_fee_payment_allocations` row is written against this due; never edited directly
- `created_at` / `updated_at`
- Unique: `(student_fee_item_id, due_date)`

Generated when a `tb_student_fee_items` row is created/activated: a Monthly item gets 12 due rows across the academic year (`due_date` = each month's `due_day` from the source `tb_fee_structure_details`), Quarterly gets 4, Half-Yearly gets 2, Annual/One Time gets 1.

**Mid-year admissions:** the floor for the first generated due is the **first due date on or after the student's admission date** (not the start of the admission month) — so a student admitted Oct 15 with a due day of the 1st gets their first installment due Nov 1, not an Oct 1 installment that's already overdue on day one of enrollment. A student admitted before a due date in their admission month still gets that month's installment. One Time/Annual charges are dated from the admission day instead of the academic year start, so they're never overdue for a period before the student joined.

**Gap case:** it's possible every remaining configured due date in the academic year falls before the admission date (most commonly for Quarterly/Half-Yearly, e.g. a Half-Yearly fee due Apr 1 and Oct 1, student admitted Oct 15 — both dates have passed; the same rule applies uniformly to Monthly too if ever admitted after the last due date in the year). In that case, generate exactly **one** installment dated at the admission date, for the normal per-period amount (no proration) — the student still owes the fee, there just wasn't a remaining scheduled date for it. **Built, tested, and confirmed.**

**Status is never a stored column** — always computed at read time:
- `Paid`: `amount_paid >= amount_due`
- `Partially Paid`: `0 < amount_paid < amount_due`, and `due_date` is still in the future
- `Overdue`: `amount_paid < amount_due` and `due_date` has passed (this wins over Partially Paid — a partly-paid installment past its due date is Overdue, since that's the state needing action)
- `Pending`: `amount_paid = 0` and `due_date` is in the future

This is what makes "recalculate overdue status without incorrectly marking students overdue" automatic when a due date changes — there's no stored flag to go stale.

**Due date changes:** if the School Admin updates `due_day` on `tb_fee_structure_details` (e.g. extends the monthly deadline from the 10th to the 15th), only **unpaid** (`amount_paid = 0`) future `tb_student_fee_dues.due_date` values are regenerated. Any due with a payment already allocated keeps its original `due_date` — payment history is never rewritten. A concession applied to an in-progress schedule behaves the same way: installments already due keep their amount, and the full-year reduction comes off the future ones.

### `tb_fee_payments` (payment transactions — the only thing that marks something paid)
- `payment_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `student_id` VARCHAR(20) FK → tb_students
- `school_id` VARCHAR(100) FK → tb_schools
- `payment_date` TIMESTAMPTZ
- `amount` NUMERIC(12,2) — total of this transaction, may cover multiple dues at once
- `payment_mode` VARCHAR(30) — Cash, Cheque, UPI, Card, Bank Transfer, Online
- `receipt_number` VARCHAR(50) — school-scoped, sequential, human-readable (e.g. `RCP-2026-0001`, per school per year). Allocated under a per-school database lock so concurrent payments queue instead of colliding (an earlier retry-only approach could exhaust its 3 tries and 500 under load — fixed). The same lock pattern was reused for admission application numbers (section 36) and for Subscription invoice numbers (section 39).
- `collected_by` BIGINT FK → tb_users, nullable
- `remarks` TEXT, nullable
- `status` VARCHAR(20) default `Active` — `Active` or `Voided`
- `voided_by` BIGINT FK → tb_users, nullable
- `voided_at` TIMESTAMPTZ, nullable
- `void_reason` TEXT, nullable — required when voiding
- `created_at` / `updated_at`
- Unique: `(school_id, receipt_number)`

**Voiding (soft void, never hard-deleted):** `POST /FeePayment/{id}/void` (not `DELETE`). Body requires a non-blank `voidReason`. In one transaction: lock the affected `tb_student_fee_dues` rows, subtract each of the payment's allocations from the corresponding due's `amount_paid`, set `status = Voided` with `voided_by`/`voided_at`/`void_reason`. The payment row, its allocations, and its receipt number are never deleted or reused — a voided receipt stays printable, clearly marked VOID. Affected installment status simply recomputes from the reduced `amount_paid`. Voiding an already-voided payment returns 404 (not 409 — accepted as-is). Only School Admin and Accountant may void or record a payment (`CanManageFees`, section 25). No time limit — the audit trail is the control. Voiding does not track or move actual cash (see section 23). This soft-void pattern was reused directly for Subscription payments (section 39).

### `tb_fee_payment_allocations` (splits one payment across one or more dues)
- `allocation_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `payment_id` BIGINT FK → tb_fee_payments (cascade delete)
- `fee_due_id` BIGINT FK → tb_student_fee_dues
- `allocated_amount` NUMERIC(12,2)
- `created_at` TIMESTAMPTZ
- Unique: `(payment_id, fee_due_id)`

A parent paying off 3 months of tuition arrears in one transaction produces one `tb_fee_payments` row and 3 `tb_fee_payment_allocations` rows, each updating the corresponding due's `amount_paid`. The caller can send an explicit split, or omit it for auto-allocation (oldest due first). Validated: allocations must sum to the payment amount exactly, every due must belong to the same student+school, and no allocation can push a due's `amount_paid` above its `amount_due`. This exact allocation pattern was reused for Subscription payments against multiple outstanding invoices (section 39).

### Student list fee status (built)
`GET /Student/{schoolId}` returns, per student, `feeStatus`, `feeTotalDue`, `feeTotalPaid`, `feeOutstanding` — scoped to the list's academic year, computed in one grouped query across all listed students (no N+1). Overall status priority:
- `Overdue` — any due is Overdue
- `Partially Paid` — else, any due has `0 < amount_paid < amount_due` (this also covers "some installments fully paid, rest untouched, none overdue")
- `Pending` — else, no amount paid yet on anything
- `Paid` — else (every due fully paid, **or** the student has fee items but zero amount owed — e.g. every optional fee switched off, or a 100% concession — since nothing is outstanding)
- `Not Set` — the student has no `tb_student_fee_items` for the year at all (no fee structure assigned)

A `feeStatus` filter is available on the same list endpoint (`All` / `Overdue` / `Partially Paid` / `Pending` / `Paid` / `Not Set`), applied server-side after status is computed; an unrecognized value returns 400.

### Fee Dashboard (built)
`GET /api/FeeDashboard?academicYearId={required}&classId=&sectionId=&days=` — scoped to one academic year (optionally narrowed to class/section), returns:
- `totalCollected` — sum of **Active** payment allocations to installments in scope for the year (not raw `tb_fee_payments.amount`, since one payment carries no year of its own and summing the raw amount could mix years for a payment spanning two — allocations are scoped correctly)
- `totalOutstanding` — sum of `amount_due - amount_paid` across all dues in scope
- `overdueAmount` / `overdueCount`
- `upcomingAmount` / `upcomingCount` — unpaid/partially-paid installments due from today through today+`days` (default 7, caller can widen), excluding anything already Overdue so nothing is double-counted
- a month-by-month collected total for the academic year (plain table in the frontend — no new charting library was introduced)

Access: `CanViewFees` (section 25) — School Admin and Accountant get full access including the `canManage`-gated actions (class-wise report, CSV export, per-student Fees link); Principal gets identical numbers read-only. Runs as 4 queries per load regardless of student count (2 validation lookups + 1 grouped installment aggregate + 1 monthly payment sum) — no per-student loop. This dashboard-as-aggregate-endpoint pattern (one purpose-built endpoint composing existing data, not N round trips) was reused directly for the Student Dashboard (section 40), Teacher Dashboard (section 41), and the Super Admin dashboard (section 39).

### Reports (built)
- **Student-wise fee statement**: not a separate endpoint — the existing student Fees tab (items, dues, payment history, void) already is this report for the student's current enrollment year, so the dashboard links into it rather than duplicating it. A past-year statement would need a year parameter added to the existing Fees tab endpoints (not yet needed/built).
- **Class-wise collection report**: `GET /api/FeeReports/class/{classId}?academicYearId=` — per-student total due/collected/outstanding/status plus a class total row, sortable client-side (defaults to highest outstanding first), reuses the same grouped query as the student list (no N+1). CSV export is a client-side, no-dependency export, available to School Admin and Accountant only (not Principal, per `canManage`).

### Student-record access for Accountant (built)
`GET /api/Student/{schoolId}/{studentId}` returns a **limited view** (`limited: true`) when the caller is an Accountant who isn't also School Admin: student id, admission number, name, status, class, section, year, roll number. Everything else — DOB, gender, blood group, category, email, mobile, masked Aadhaar, photo, login id, and the entire guardian list — is stripped server-side, not just hidden in the UI. School Admin, Principal, and Teacher continue to get the full profile. Photo upload/remove and create-login on this endpoint are refused (403) for Accountant. Frontend-side, the student page opens straight on the Fees tab for Accountant with no Profile tab rendered, and "Back" returns to the class-wise report with filters preserved. (Student-endpoint role checks were hardened further during the section 36 work — see that section for the Student/Guardian-blocking fix and the School-Admin-only write restriction.)

### A real RBAC gap found and closed via the Teacher Dashboard build (section 41)
While building the Teacher Dashboard, three Fee endpoints were found returning 200 (not 403) for a Teacher caller: `GET /api/StudentFee/{id}`, `GET /api/StudentFee/{id}/fee-dues`, `GET /api/FeePayment/students/{id}`. These should have been `CanViewFees`-gated (School Admin/Accountant/Principal only, per this section and section 25) from the start. Closed immediately, as its own commit separate from the Teacher Dashboard feature — consistent with the project's standing practice (section 25) of fixing a found gap right away rather than deferring it to the separately-deferred project-wide RBAC pass. Confirmed: Teacher now gets 403 on all three; School Admin, Accountant, and Principal are unaffected; full regression re-run green.

### Build status — MODULE COMPLETE
- **Stage 1** (fix existing-student load crash): done.
- **Stage 2** (`tb_student_fee_items`, `tb_student_fee_dues`, due-day config, due generation, admission-time fee configuration, Fees tab with due schedule + status badges): done and deployed.
- **Stage 3** (`tb_fee_payments`, `tb_fee_payment_allocations`, payment collection, receipts, voiding, mid-year/gap fix, RBAC on both fee-payment endpoints, receipt-number concurrency lock): done and deployed, confirmed against real `smss-db`.
- **Stage 4** (student list fee-status column + filter, Fees tab Paid/Outstanding columns): done and deployed, confirmed against real `smss-db`.
- **Stage 5** (Fee Dashboard, class-wise report, `CanViewFees`): done and deployed, dashboard figures cross-checked to the rupee against real `smss-db` and the Fees tab.
- **Security closeout** (Accountant frontend access to the Fees tab, plus the server-side RBAC it surfaced — `CanConfigureFees` on all fee-setup/billing-config writes, limited student-profile view for Accountant): done and deployed, confirmed against real `smss-db`.
- **Second security closeout** (the three Teacher→Fee-endpoint leaks found via the Teacher Dashboard build, see above): done and deployed, confirmed against real `smss-db`.
- **No open items.** A project-wide RBAC pass covering whatever's still unchecked elsewhere remains separate future work (section 25) — not part of this module, and not blocking it.

## 29. Employee Management module (registration + login) — STAGE 1 COMPLETE

One table holds every staff member — Principal, Teacher, Accountant, etc. There is no separate Teacher table: which system role(s) an employee holds is assigned via the existing `tb_user_roles` mechanism (same pattern School Admin already uses), not by which row they're in. Designation (section-specific job title, e.g. "Senior Teacher") and system role (TEACHER, PRINCIPAL, ...) are deliberately separate things — an employee's designation label doesn't drive their login permissions, the role assignment at login creation does.

Depends on the existing school-owned `tb_employee_designations` / `tb_employee_departments` masters (built earlier as Core School Masters). Decided to use `status_id → lut_status` for the "hide this row" convention rather than a boolean, matching how `tb_students`, designations, departments and document types already do it project-wide — the Fee module's `isactive` boolean naming doesn't apply here since the Student/Employee side of the project uses `status_id` instead.

### `lut_employment_status` (global lookup, small/fixed list)
- `employment_status_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `status_name` VARCHAR(50) — Active, On Leave, Resigned, Terminated, Retired
- `status_code` VARCHAR(30)
- `blocks_login` BOOLEAN — true for Resigned, Terminated, Retired; false for Active, On Leave. This flag, not a hardcoded status-name check in code, is what the login logic reads — so adding a new blocking status later is a data change, not a code change.
- `is_active` BOOLEAN — column naming note: see section 27's `lut_fee_frequency` entry and section 31 for the project-wide standard (`is_active`, not `isactive`); this table follows the standard.

### `tb_employees`
- `employee_id` VARCHAR(20) PK — business-generated: `{schoolShortCode}EM{nnn}` (e.g. `APS001EM001`), assigned via a per-school **locked max-plus-one** (not a simple count-plus-one, which can collide under concurrent creates — confirmed with 6 simultaneous creates giving 6 distinct consecutive ids)
- `school_id` VARCHAR(100) FK → tb_schools
- `designation_id` BIGINT FK → tb_employee_designations
- `department_id` BIGINT FK → tb_employee_departments
- `employment_status_id` BIGINT FK → lut_employment_status
- `employee_type` VARCHAR(20) — `Teaching` or `Non-Teaching`. Consumed by Class-Teacher Assignment (section 30) and Timetable (section 33), both of which require `Teaching` plus the TEACHER role to be eligible.
- `first_name` / `middle_name` (nullable) / `last_name`
- `gender_id` BIGINT FK → `lut_gender`, `blood_group_id` BIGINT FK → `lut_blood_group` — real foreign keys, unlike the Student module's equivalent plain-integer columns (students were left as-is; Employee doesn't inherit that gap)
- `date_of_birth` DATE
- `email` VARCHAR, nullable — unique per school, case-insensitive (the Student module doesn't enforce an equivalent uniqueness; Employee does)
- `mobile` VARCHAR — required
- `alternate_mobile` VARCHAR, nullable
- `address` TEXT
- `date_of_joining` DATE
- `date_of_leaving` DATE, nullable
- `qualification` TEXT, nullable
- `photo_path` VARCHAR, nullable — `{schoolCode}/employees/{employeeId}/photo_<timestamp>.<ext>`, same validation as student photos (2 MB limit, file-signature check, not just extension)
- `status_id` BIGINT FK → lut_status — the project-wide "hide this row" toggle, independent of `employment_status_id`
- `created_at` / `updated_at`

### `tb_employee_documents`
Mirrors the document-upload pattern built fresh for this module (the Student module had no equivalent — only `tb_admission_documents` existed, nothing reusable). FK'd to `employee_id`, uses the existing document-type master filtered to types that apply to Employee or Both. Files are stored in a **private** folder, never served by direct URL — only through an authenticated, School-Admin-gated download endpoint. Accepts PDF and images up to 5 MB with a file-signature check. Removing a document hides the row and keeps the file (consistent with the project's no-hard-delete convention). A school needs at least one document type with "applies to" Employee or Both configured before employee document upload will work — the UI surfaces this rather than failing silently.

### Login creation
`POST /api/Employee/{id}/create-login` — a separate action after the employee record exists, not automatic at registration (mirrors how Student login creation already works in this codebase, deliberately not a new pattern). Takes `{roleIds}`. Login id is the employee id; a random 12-character temporary password is shown once and emailed (not the Student flow's name-plus-birthday pattern — a weaker scheme that's fine for a student but not appropriate to carry over here). Returns 409 if a login already exists, and 409 if the employee's employment status would leave the new login blocked from the start (see login gating below) — no point creating a login that can't be used.

**Assignable roles are an allow-list by `role_code`**: `SCHOOL_ADMIN`, `PRINCIPAL`, `TEACHER`, `ACCOUNTANT`, `ADMISSION_STAFF` (the last added in section 36), read from `lut_roles` but filtered to this set — not "every active role except Super Admin" (an earlier draft that would have offered Student/Guardian for an employee login, which made no sense). `SUPER_ADMIN`, `STUDENT`, `GUARDIAN` are excluded in code regardless of what's in the table. Adding a future staff role to the allow-list is a one-line change, no schema change — exactly what happened when `ADMISSION_STAFF` was added.

### Login gating — two independent switches
A login works only when **both** are true:
1. `tb_employees.status_id` resolves to Active (the "hide this row" toggle), **and**
2. The employee's current `employment_status_id` has `blocks_login = false`.

Changing one does not touch the other — e.g. deactivating the row (switch 1 off) then later marking the employee Active again in employment status (switch 2) does **not** re-enable the login, because switch 1 is still off; both have to say "allow" independently. This was specifically tested: toggle record Inactive → set Terminated → set Active (still refused, record switch is off) → toggle record Active (now works). The API's token-refresh check also re-validates both switches, so an already-active session is cut off the moment either one flips, not just new logins.

### Authorization (current state)
`[Authorize(Roles = ...)]` attributes are commented out project-wide (see section 25) — Employee uses an in-controller `IsSchoolAdmin` claim check instead, applied to **every** endpoint including reads. So for now Principal, Accountant, and Teacher all get 403 on employee data, including just viewing the list — see the section 24 footnote. This is deliberately conservative to start, not a long-term design; loosen it (e.g. Principal view access) when actually needed, following the `CanViewFees`-style pattern from section 25 rather than widening `IsSchoolAdmin` itself.

**One narrow exception, added for the "My Profile" screen (section 8):** `GET /api/Employee/me` — self-only, any employee login can read their own record regardless of role, a School Admin login gets 404 (no employee row to show). This doesn't loosen `IsSchoolAdmin` on any existing endpoint; it's a new, separate, self-scoped read, the same pattern Timetable's `/my` and Class-Teacher's `/check` already use.

### Build status
- **Stage 1** (schema, registration CRUD, photo + document upload, employment status, login creation, role-gated login): built, tested, and **deployed to real `smss-db`** (existing data confirmed untouched by the migration). Backend and frontend suites green. Teacher login confirmed end-to-end.
- **Not yet built**: Teacher-Subject Mapping as a standalone concept (subject-level teaching assignments are now effectively captured per-slot by Timetable, section 33, rather than a separate persistent mapping table), Employee Attendance/Salary-Payroll (future modules per section 11, not designed yet — distinct from the now-built Student Attendance, section 31; Employee Leave is now built, section 34; a school-level payroll module, if ever built, would also be distinct from the Super Admin's Subscription & Billing, section 39), broader role access beyond School Admin (see Authorization above).
- **Small pending UI polish**: a warning in the employee form when choosing Resigned/Terminated/Retired, since the server already enforces the login-block correctly but the form doesn't yet hint at the consequence before saving. (Prompted for; status not yet confirmed back.)

## 30. Class-Teacher Assignment module — COMPLETE, DEPLOYED

The first step toward Attendance (section 31): a hard, server-enforced answer to "is this employee allowed to mark attendance for this section today," rather than trusting that any TEACHER-role login picked the right section.

### `tb_class_teacher_assignments`
- `assignment_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `academic_year_id` BIGINT FK → tb_academic_years (same target `tb_fee_structures` uses)
- `class_id` BIGINT, `section_id` BIGINT — composite FK to `tb_sections(section_id, class_id)` (a new unique constraint was added to `tb_sections` to support this), which guarantees a section and its stated class can never mismatch — confirmed rejected on a raw insert with the wrong class.
- `employee_id` VARCHAR(20) FK → tb_employees
- `status_id` BIGINT FK → lut_status — the project-wide hide-row pattern; reassigning a section **deactivates the old row and inserts a new one** in the same transaction rather than overwriting it, so "who was class teacher of 8-B last term" stays answerable.
- `assigned_by`, created/updated audit columns

**Real schema note:** `tb_sections` is its own table (`section_id`, `class_id`, `section_name`, `status_id`) and is **not** year-scoped — a section persists across academic years, which is exactly why the academic year lives on the assignment, not the section.

**One active assignment per section per year, enforced at the database level**: a partial unique index on `(school_id, academic_year_id, class_id, section_id) WHERE status_id = <Active>`, with the Active status id looked up at migration run time rather than hardcoded (confirmed `sid = 1` on both the test copy and the real `smss-db`, but checked, not assumed). Confirmed rejecting a second concurrent active row under 6 simultaneous assignment attempts (exactly one survives), both on the test copy and the real database.

**Eligible teacher** = employee is `status_id` Active, `employee_type = Teaching`, current employment status doesn't block login (reuses the same check as section 29's login gating), and holds an Active login with an Active role of code `TEACHER` (role-code match, same pattern as the Employee login allow-list — the Teacher role may sit alongside other roles on the same login).

**Decided:** a class teacher who later becomes ineligible (e.g. Terminated) keeps their historical assignment row — the admin can see and replace them — but the attendance `check` answers `false` for them, and the UI dropdown shows them as "no longer eligible." Mirrors the `blocks_login` design in spirit: the live answer reflects current reality, the row stays as history.

**Decided:** no restriction on one teacher covering multiple sections — realistic for small schools, not worth a constraint until an actual school needs it. (Would be a second partial unique index if ever required.)

### Endpoints (`/api/ClassTeacher`, School Admin only except `/check`)
- `POST assign` — assign/reassign in one transaction (old row → Inactive, new row → Active). Assigning the same teacher again is a no-op.
- `POST unassign` — marks the active row Inactive; 404 if there isn't one.
- `GET current` — the section's active class teacher, or `200` with `null` data if none.
- `GET` (list) — every active section with its teacher or none, plus a missing-count, in one query (used for the "sections missing a class teacher" admin banner).
- `GET history` — past and current assignments for a section.
- `GET eligible-teachers` — the dropdown's source list.
- `GET check?employeeId&sectionId[&academicYearId]` — "is this employee the active class teacher of this section right now" (year defaults to current). **School Admin may ask about anyone; a Teacher may only ask about themselves** (403 otherwise). Also exposed in-process as `IClassTeacherService.IsClassTeacherAsync` — consumed by Attendance (section 31) and Leave Management (section 34).

### Frontend
Lives on the existing School Setup → Section page — no new nav item. Academic-year picker (defaults to current year), a "Class Teacher" dropdown per active section row, a "Missing" flag + count banner for unassigned sections, "Not assigned" to unassign, snaps back on a failed save. A reusable `template` column type was added to the shared table component to host the dropdown in a cell.

### Deployment
Migration `Docs/smss-class-teacher-assignments.sql` run against real `smss-db` (backup `smss-db-before-class-teacher.dump` taken first — same convention as the Employee deployment). Smoke-tested against real data: assign/reassign/history/check all confirmed correct on real sections, the partial unique index confirmed to key off the real `lut_status` Active id (`sid = 1`), a raw-SQL second-active-row insert confirmed rejected on the real database, and existing schools/users/students/employees confirmed byte-identical before/after (only `tb_users.last_login_at` changed, from the smoke test's own sign-ins) — test data created during the smoke test was fully cleaned up afterward.

### Build status — COMPLETE
Backend and frontend suites green (backend: eligible-teacher filtering, assign/reassign/unassign/history, concurrency, validation, the attendance check for self/admin/ineligible-teacher callers, 403 for non-admins — all covered; frontend: 371 tests/39 files passing, including a real bug the new specs caught and fixed — the "no class teacher" banner wasn't recalculating because it read a form control directly instead of reacting to it). Deployed and confirmed on real `smss-db`. No open items.

## 31. Attendance module (daily, class-teacher-only) — COMPLETE, DEPLOYED

Scoped deliberately narrow per the roadmap decision: daily whole-day attendance only (no period-wise marking — that depends on Timetable, section 33), Present/Absent only (no Late/Half-Day yet — a lookup table, extendable without a schema change), marked once per section per day by that section's active class teacher (section 30).

### Roster source (discovered, not assumed)
No new table was needed. A student's current class/section comes from the existing `tb_student_enrollments`: `student_id`, `academic_year_id`, `status_id`, `roll_number`, `class_section_id` (holds `tb_sections.section_id`, no FK constraint on it), unique on `(student_id, academic_year_id)` — so a student has exactly one section per year, and a mid-year section move is an update to this one row, not a new row. The active roster of a section for a year is every enrollment in that section with Active status whose student is also Active.

### `lut_attendance_status` (global lookup)
- `attendance_status_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `status_name` VARCHAR(50) — Present (1), Absent (2)
- `status_code` VARCHAR(30)
- `is_active` BOOLEAN — this table is the reference point for the project-wide `is_active` naming standard (see section 27's `lut_fee_frequency` note and section 29).

### `tb_student_attendance`
- `attendance_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id`, `academic_year_id`, `section_id`, `class_id` (denormalized from the section via a composite FK, same reasoning as `tb_student_fee_dues` denormalizing `student_id` — keeps class-wise reporting off an extra join), `student_id`
- `attendance_date` DATE
- `attendance_status_id` BIGINT FK → lut_attendance_status
- `marked_by` BIGINT FK → tb_users, `marked_at` TIMESTAMPTZ
- `corrected_by` BIGINT FK → tb_users nullable, `corrected_at` TIMESTAMPTZ nullable, `correction_reason` TEXT nullable (≤500 chars) — a database check constraint requires all three together, with a non-blank reason, whenever any is set
- Unique: `(student_id, attendance_date)` — one mark per student per day, enforced at the database level as the backstop behind the application logic

### Marking — `POST api/Attendance/submit`
A whole-section, one-day batch write: `{sectionId, date, marks: [{studentId, attendanceStatusId}]}`.
- The `date` must equal the server's India-date for this endpoint — no backdating through this path (that's what correction/backfill is for).
- Caller must be the section's active class teacher for that date's academic year (`IClassTeacherService.IsClassTeacherAsync` — a Terminated or reassigned-away teacher is correctly refused), or School Admin.
- The submitted list must cover **every** currently active student in the section's roster — a missing, unknown, duplicate, or since-left student id is rejected (400, naming the ids) and **nothing is written**. No silent defaulting.
- Resubmitting the same section+date today **overwrites** the existing marks (upsert) — this is the entire "same-day edit" mechanism; there's no separate edit endpoint.
- Section-day writes are locked during the transaction, with the unique constraint as a second backstop. Confirmed under load: 6 simultaneous submits for one section+day all return 200 and leave exactly one consistent set of rows (never a mix of two submissions); concurrent submits for different sections don't interfere; a student moved to another section mid-write correctly gets 409 with nothing written.

### Correction / backfill — `PUT api/Attendance/correct` (School Admin only)
One endpoint handles both: if the student already has a mark for that day, it's **changed**; if not, one is **created** (a backfill for a day the class teacher never marked at all). The response's `created` flag says which happened.
- Requires a non-blank reason, ≤500 characters, always.
- No time limit — correcting or backfilling 45 days back is the same as today, consistent with the fee-payment-void precedent (section 28): the audit trail is the control, not a lockout window.
- A backfilled row gets the student's section/class/year from their enrollment as of that date, and must fall on or after the student's enrollment date (added as a rule beyond what was originally specified — prevents "attendance" existing before a student had even joined; the error names the actual enrollment date).
- A student who has since left the school can still be backfilled, so their historical record stays completable.
- Repeating a backfill with the **same** status is rejected 400 ("already marked"); a **different** status on an already-marked day behaves as an ordinary correction.
- **A same-day admin correction or backfill blocks that section's class teacher from resubmitting for the rest of the day (409)** — deliberate: a full-section resubmit would silently overwrite the admin's entry, so it's refused instead. The teacher can still view the day (both marks show as corrected) and the admin finishes marking the rest of the section via further backfills if needed. For past days, this never arises since the teacher can no longer submit for them anyway.
- Confirmed under load: 6 simultaneous backfill attempts for the same student+day leave exactly one created row, the rest correctly rejected as "already marked," no server errors.

### Reads
- `GET section/{id}?date=` — the roster with each student's mark for that date, or unmarked; shows a student who has since left but still has a mark for that day. Readable by the section's class teacher or School Admin.
- `GET student/{id}?from=&to=` — a student's attendance history (max 366-day range), with a per-status summary (keyed by status code, so a future status needs no code change) and a present-percentage figure. Readable by the student's class teacher or School Admin, **or by the student themselves (read-only, own record only) — added to feed the Student Dashboard, section 40.**
- `GET missing?date=&academicYearId=` — active sections that have students but no attendance rows yet for that date (School Admin only) — note: this has no concept of holidays/non-working days yet (section 21/32 calendar isn't wired in), so it will list every calendar day including Sundays until this gets explicitly connected.
- `GET my-sections` — the sections the calling teacher can mark today (feeds the teacher's own marking screen).

### Monthly report (added after the original build)
`GET /api/Attendance/report/monthly?sectionId=&year=&month=[&academicYearId=]`, plus `/report/monthly/pdf` and a small `/report/options` feeding the pickers. **Authorization:** School Admin (any section), Principal (any section, read-only; this is the Principal's first attendance read, no mark or correct), and a Teacher who is the active class teacher of that section (`IClassTeacherService.IsClassTeacherAsync`). Everyone else 403, another school's section 404. Computed in seven DB commands regardless of class size, no per-student loop.
- **Working days:** Sundays (the school week is Mon to Sat, matching Timetable, section 33), active Academic Calendar events in the Holiday category (section 32), and days outside the academic year are non-working: returned flagged, greyed in the grid, excluded from the percentage denominator and from the "not marked" count. This is the first place Attendance learns about holidays; the existing `/missing` endpoint was deliberately left unchanged (it still has no holiday or Sunday awareness, see section 46).
- **Per student:** present days, absent days, attendance % = present / (present + absent) over marked working days only. A mark on a non-working day is shown but not counted. A student's days before their enrolment date don't count for them; a student who has since left but has marks that month is still listed. The summary counts working days only up to today.
- **Class summary:** average % (the mean of the exact per-student percentages), number of students below 75%, working days, and working days with nothing marked at all (a missed-marking signal for the admin).
- **Frontend:** "Attendance Report" next to Mark Attendance for School Admin, Principal and Teacher (a Teacher who is not a class teacher gets a clear empty state). Month and academic-year pickers, class/section pickers for admin and Principal (a class teacher gets only their own section), summary strip, a grid with sticky roll/name and Present/Absent/% columns, one column per day with P / A / dash marks, Sunday and holiday columns greyed, sub-75% highlighted. CSV export in the browser; print-ready A4 landscape PDF from the server (QuestPDF, section 45).
- **Verified:** report numbers matched an independent raw-SQL recomputation for Sep, Oct and Nov across all 30 sections on the scratch copy and across all 90 real section-months on `smss-db`; the scratch data covered a Sunday, a Holiday event, a mid-month joiner, a student who left, and a month with no attendance.

### Frontend
`/attendance/mark` — a "Mark Attendance" nav item for Teacher and School Admin. Every student defaults to Present; tapping flips a student to Absent (fastest path for the common case, since most students are present most days); a single Submit sends the whole section. Reopening an already-marked day shows the saved state and the button reads "Update attendance." A "Mark all present" shortcut exists. Built so a future status (e.g. Late) slots into the same tap-cycle with no code change. No admin correction screen and no "who hasn't marked" screen exist yet — the endpoints are ready for them, the UI isn't built (see sections 7, 15). Student's own attendance is now viewable, read-only, via the Student Dashboard (section 40); Guardian still has no access at all (section 14).

### Deployment
Migration `Docs/smss-attendance.sql` run against real `smss-db` (backup `smss-db-before-attendance.dump` taken first). Smoke-tested against real data: real roster/roll-order/active-student filtering confirmed correct against real enrollments; a temporary stand-in teacher was created, assigned, tested, and fully removed afterward (the real class teacher's password wasn't known/reset for this test); submit, resubmit, correction, and backfill all confirmed working against real student rows, with all test-created data cleaned up afterward; existing data confirmed byte-identical before/after.

### Build status — COMPLETE
Backend suite covers roster shape, submit success/resubmit/rejection cases, authorization, concurrency, database-level constraint enforcement, correction/backfill rules, and read access/error cases. Full backend suite passes, 0 failures. Frontend: 384 tests/40 files passing, ng build clean. Deployed and confirmed on real `smss-db`. No open items — everything explicitly out of scope (admin UI screens, Guardian views, holiday awareness) is deferred future work, not a gap in what was asked for.

## 32. Academic Calendar module — COMPLETE, DEPLOYED

Section 21's School Calendar, built. Scoped deliberately simple per the roadmap decision: no audience targeting (every role sees every event), a fixed global category list (not school-customizable).

### `lut_event_category` (global lookup)
- `event_category_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `category_name` VARCHAR(50) — seeded: Holiday (#22c55e), Exam (#ef4444), PTM (#f59e0b), Staff Meeting (#3b82f6), School Event (#8b5cf6), Other (#6b7280)
- `category_code` VARCHAR(30)
- `color_hex` VARCHAR(7) — database check constraint requires `#rrggbb` format
- `is_active` BOOLEAN

### `tb_school_events`
- `event_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `academic_year_id` BIGINT FK → tb_academic_years — **every event must fall entirely within one academic year** (decided: keep this constraint; a holiday spanning two academic years would need two events — a rare enough boundary case that splitting is an acceptable workaround rather than relaxing the rule)
- `event_title` VARCHAR
- `start_date` DATE, `end_date` DATE (defaults to `start_date` if omitted; database rejects `end_date < start_date`)
- `is_all_day` BOOLEAN
- `start_time` / `end_time` TIME, nullable — a database check constraint requires both present together only when `is_all_day = false`, and on a single-day timed event requires `end_time > start_time`
- `event_category_id` BIGINT FK → lut_event_category
- `description` TEXT, nullable
- `created_by` BIGINT FK → tb_users
- `status_id` BIGINT FK → lut_status — soft delete, no hard delete

### Authorization
`CanManageEvents()` — School Admin and Principal (write access); every signed-in role in the school can read (no audience targeting in v1). This is the first module where Principal got a real write permission outside Fees' read-only case (section 25) — deliberately a small named helper, not an overload of `IsSchoolAdmin`.

### Endpoints (`/api/SchoolEvent`)
- `POST` / `PUT` / `DELETE` (soft, via `status_id`) — `CanManageEvents` only.
- `GET ?from=&to=[&academicYearId=]` — events overlapping a date range (max 400 days), for the calendar grid. If `academicYearId` is omitted, the server resolves it from `start_date`.
- `GET /upcoming?take=1-50` (default 5) — the next events from today, soonest first; an event already in progress is included and flagged `isOngoing`.
- `GET /categories` — the category list with colors, for the form and legend.

### Frontend
`/calendar` — nav item right after Dashboard, visible to every school role (School Admin, Principal, Teacher, Accountant, Student, Guardian — not Super Admin or a custom role). Month view (6-week grid, **Sunday-first** — distinct from Timetable's Monday-first week, section 33, both correct for their own context) with colored event chips, multi-day events shown on every day they cover, a "+N more" affordance on busy days, a color legend, an upcoming-events side panel, and an event details popup. School Admin/Principal additionally get Add/Edit/Delete, with an all-day toggle that shows/hides the time fields and a category picker showing each category's color. Week/day/list views were explicitly deferred — month view plus the upcoming list covers the real need for v1.

### Deployment
Migration `Docs/smss-school-events.sql` run against real `smss-db` (backup `smss-db-before-school-events.dump` taken first). Smoke-tested against real data: a real event created by School Admin, confirmed visible to Teacher/Student/Accountant/Guardian logins as read-only, confirmed write-rejected for those roles, existing data confirmed untouched.

### Build status — COMPLETE
Backend suite covers creation/validation (dates, times, category state, academic-year containment, length limits), update (including all-day↔timed switching), database-level constraint enforcement, write authorization (Principal can write, Teacher/Student/Accountant/Guardian get 403, cross-school 404), soft-delete behavior, and read behavior (uniform across roles, boundary-correct overlap queries, ordering, upcoming-list edge cases). Full backend suite passes, 0 failures. Frontend: 419 tests/43 files passing, ng build clean. Deployed and confirmed on real `smss-db`. No open items — audience targeting and week/day/list views are explicitly deferred, not gaps.

## 33. Teacher Timetable module — COMPLETE, DEPLOYED

Section 19's Timetable, built. Depends on the existing school-owned Subject masters (`tb_subjects`, `tb_class_subjects` — found already built from earlier Academic Setup work and reused as-is, not rebuilt) and reuses the Class-Teacher Assignment's (section 30) history/reassignment and composite-FK patterns directly.

### `tb_periods` (school-owned "bell schedule")
- `period_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `period_number` SMALLINT
- `start_time` / `end_time` TIME
- `status_id` BIGINT FK → lut_status
- Unique: `(school_id, period_number)` — enforced regardless of active status (consistent with how uniqueness is enforced project-wide, e.g. `tb_fee_structures`), so a period number can't be reused while an inactive row with that number still exists.
- Not academic-year-scoped — a school's bell schedule rarely changes year to year. Managed at `/school-setup/periods`, School Admin only. Guards: an Active period can't be deactivated while timetable entries reference it as Active, and two Active periods can't have overlapping time ranges.

### `tb_timetable_entries`
- `timetable_entry_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `academic_year_id` BIGINT FK → tb_academic_years
- `class_id`, `section_id` — composite FK to `tb_sections(section_id, class_id)`, same pattern as Class-Teacher Assignment (section 30)
- `day_of_week` SMALLINT — **1 (Monday) through 6 (Saturday); Sunday is rejected** at both the database and API level (the week is **Monday-first** here, distinct from the Calendar's Sunday-first week, section 32 — both correct for their own context)
- `period_id` BIGINT FK → tb_periods
- `subject_id` BIGINT FK → tb_subjects
- `employee_id` VARCHAR(20) FK → tb_employees (the teacher)
- `room_no` VARCHAR — free text, **not** checked for double-booking (some schools legitimately share rooms)
- `status_id` BIGINT FK → lut_status

**Reassignment reuses the Class-Teacher Assignment pattern exactly:** changing a slot's subject/teacher/room deactivates the old row and inserts a new one in the same transaction — no explicit "effective from" field, history lives in the `status_id` trail.

**Two partial unique indexes, both on Active rows, both confirmed holding under concurrent writes:**
1. One active entry per `(school_id, academic_year_id, class_id, section_id, day_of_week, period_id)` — a class/section can't have two subjects in the same slot.
2. One active entry per `(school_id, academic_year_id, employee_id, day_of_week, period_id)` — **a teacher can never be double-booked**, confirmed rejecting a conflicting assignment with 409 naming the conflicting class/section/subject, both at the application layer and as a database backstop. **Decided: keep this strict** — combined/merged-class teaching (one teacher, two sections, same slot) isn't supported for now; a real enough need for it later would be an explicit, separate exception, not a loosened constraint.

**Validation decided:** a subject must already be mapped to the section's class via the existing Class-Subject Mapping before it can be assigned to a timetable slot (keeps the timetable from scheduling a subject the class doesn't actually take) — **kept enforced**. A teacher is eligible (Active employee, `employee_type = Teaching`, employment status doesn't block login) **without needing an active login** — lighter than Class-Teacher Assignment's rule, decided as correct: being scheduled and being able to view your own schedule are separable concerns, and a school may want to build out a timetable before every teacher has a login yet.

### Endpoints (`/api/Timetable`, plus `/api/Period`)
- `/api/Period` — CRUD for the bell schedule, School Admin only.
- `POST /api/Timetable/assign` — the reassign-in-one-transaction write above, School Admin only.
- `POST /api/Timetable/unassign` — clears a slot (not originally scoped, added as a natural companion to assign).
- `GET /api/Timetable/class/{sectionId}?academicYearId=` — the full weekly grid for a section (every period × every day), School Admin only for now.
- `GET /api/Timetable/teacher/{employeeId}?academicYearId=` — a teacher's full weekly grid across all their sections. **School Admin may ask about anyone; a Teacher may only ask about themselves** (403 otherwise — same self-only pattern as Class-Teacher's `/check` and Attendance's reads).
- `GET /api/Timetable/my?academicYearId=` — convenience wrapper using the caller's own `employee_id`.
- `GET /api/Timetable/student/my?academicYearId=` — **added for the Student Dashboard (section 40)**: the calling student's own current section's weekly grid, read-only, self-only (sourced from `tb_student_enrollments`, same roster pattern as Attendance/Homework).
- `GET /api/Timetable/lookups` — not originally scoped, added to feed the assignment form's dropdowns (eligible subjects per class, eligible teachers).

### Frontend
- `/school-setup/periods` (School Admin) — manage the bell schedule.
- `/timetable` (School Admin) — Academic Year + Class + Section pickers, a weekly period-by-day grid; clicking a cell assigns, changes, or clears that slot.
- `/timetable/my` (Teacher) — read-only weekly grid of the teacher's own schedule, the direct build of the reference "Teacher Time Table" image.

Principal and Guardian read access is not yet built — same conservative-by-default pattern as Attendance (section 31): endpoints are ready to support it, screens aren't built yet. Student's own weekly grid is now surfaced as a widget inside the Student Dashboard (section 40) rather than as a standalone `/timetable/my`-style page for Student.

### Deployment
Migration `Docs/smss-timetable.sql` run against real `smss-db` (backup `smss-db-before-timetable.dump` taken first; neither `tb_periods` nor `tb_timetable_entries` existed there before this). Smoke-tested against real data: real periods created, a real subject+teacher+room assigned to a real class/section/slot using the real Class-Subject Mapping data, the double-booking 409 confirmed against a real second section, teacher self/other-403 access confirmed, existing data confirmed byte-identical before/after. No real bell-schedule periods were kept from the smoke test (would have been fake data) — the School Admin needs to add the school's actual periods at `/school-setup/periods`.

**Process note for future smoke tests:** this deployment briefly swapped a real teacher's password hash to log in and test as them (restored and verified afterward, refresh tokens cleaned up) because the real password wasn't known. Decided: prefer creating a throwaway employee+login for this kind of test instead (as Class-Teacher Assignment and Attendance did), even though this one was reverted cleanly — lower risk if something fails mid-test. **This recurred once more on the Leave Management deployment (section 34), and again a third time before being escalated for good — see section 34's deployment notes.** The rule has held cleanly through every deployment since.

### Build status — COMPLETE
Backend suite covers period CRUD and guards, assignment success/validation (unmapped subject, Sunday, ineligible teacher), the two partial unique indexes under concurrent load (8 simultaneous assigns to one slot leave exactly one Active row; 6 simultaneous cross-section assigns of one teacher give a 200/409 mix, never two Active bookings), double-booking rejection naming the conflict, teacher self/other read access, the new student-self read access, and the full existing regression suite (attendance, class-teacher, employee, fee, first-login, events). All 0 failures. Frontend: 432 tests/46 files passing, ng build clean. Deployed and confirmed on real `smss-db`. No open items — Principal/Guardian read screens are deferred future work, not a gap in what was asked for.

## 34. Leave Management module — COMPLETE, DEPLOYED

Section 18's Leave workflow, built. Two separate request tables rather than one polymorphic table — Employee and Student leave have different approval chains and different business rules, and the project has consistently kept Employee and Student as separate concepts rather than a shared "Person" abstraction. No quota/balance/accrual tracking in this version (decided deliberately: pure request/approve/reject for v1; a real quota system is its own scoping exercise if it's ever needed).

### `lut_leave_type` (global lookup)
- `leave_type_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `type_name` VARCHAR(50), `type_code` VARCHAR(30)
- `applies_to_employee` / `applies_to_student` BOOLEAN — same "applies to" discriminator pattern as the document-type master (section 29)
- `is_active` BOOLEAN
- Seeded: 8 rows — Casual Leave, Sick Leave, Earned Leave, Unpaid Leave, Other (employee-side) and Sick Leave, Personal Leave, Other (student-side). "Sick Leave" and "Other" intentionally appear twice, told apart by `type_code` and the applies-to flags — not a duplicate to clean up.

### `tb_employee_leave_requests` / `tb_student_leave_requests`
Same shape, with `employee_id` (FK `tb_employees`) vs `student_id` (FK `tb_students`) as the only structural difference:
- `leave_request_id` BIGINT GENERATED ALWAYS AS IDENTITY PK, `school_id`, applicant FK, `leave_type_id`
- `from_date` / `to_date` DATE — database check: `to_date >= from_date`; a request can span at most 366 days (matches Attendance's history-range limit); dates may be in the past (for recording leave after the fact)
- `reason` TEXT — required on **apply** as well as on reject, up to 500 characters (decided during the build, not originally scoped by me, but accepted — consistent with the project's existing required-reason conventions for Attendance corrections and fee-payment voids)
- `status` VARCHAR — Pending / Approved / Rejected / Cancelled
- `applied_by` (FK `tb_users`), `applied_at`
- `approved_by` (FK `tb_users`, nullable), `approved_at` (nullable), `decision_reason` (nullable, database-required non-blank whenever `status` becomes Rejected)

**Overlap prevention, two layers:** a database **exclusion constraint** (`ex_tb_elr_no_approved_overlap` / `ex_tb_slr_no_approved_overlap`, using PostgreSQL's `btree_gist` extension — the project's first use of a PostgreSQL extension, approved on review: standard, no external dependency, confirmed working on the real `smss-db` with superuser privilege) stops a second **Approved** leave from overlapping an existing Approved one for the same person, plus the same check at the application layer. Multiple **Pending** requests for the same person/dates can coexist — only Approved rows are checked for overlap, and only at the moment of approval. Confirmed under concurrent load: 6 simultaneous approval attempts on overlapping requests give exactly one 200 and five 409s, both for employee and student leave; a raw SQL insert of a second overlapping Approved row is rejected directly by the database.

**Cancel:** only while still Pending (409 otherwise, even for School Admin) — by the applicant, whoever recorded the request, or School Admin. Confirmed: racing 3 approvals against 3 cancels on the same request leaves exactly one winner.

### Authorization
- **Employee leave:** `CanApproveLeave()` — School Admin + Principal (same shape as `CanManageEvents`, section 25). **Nobody can decide their own request** — a Principal's leave is approved by School Admin, confirmed via 403 on self-decide. (A single-School-Admin school with no Principal could theoretically have no one to approve the School Admin's own leave — accepted as a rare edge case to revisit later, e.g. letting Super Admin break the tie, not a reason to weaken the no-self-decision rule now.) Any employee with a login can apply for themselves and view `/my`; School Admin can also apply on behalf of another employee.
- **Student leave:** approved by the student's current class teacher (`IClassTeacherService.IsClassTeacherAsync`, reused directly from section 30 — confirmed that reassigning a section's class teacher correctly shifts who can act on that section's pending requests) or School Admin. Entry (apply) is from the class teacher or School Admin's side only — no Student-facing self-apply screen exists yet (consistent with Attendance/Timetable's deferred Student screens, sections 31/33), though a Student can now read their own leave history (see below). Principal and Accountant get an empty/`❌` queue by design — only the class teacher and School Admin handle student leave, per section 18's original scoping.
- **Edge case handled:** the School Admin's own login is tied to `school_id`, not an `employee_id` — there's no employee record to attach a leave request to. `/leave/my` shows an explanatory notice for that login instead of a broken form; "Record Leave" on the admin Leave Requests page is how a School-Admin-as-person applies for actual staff.

### Endpoints
- `/api/EmployeeLeave` — `POST` (apply), `PUT /{id}/decide`, `POST /{id}/cancel`, `GET /my`, `GET ?status=&employeeId=` (the employee filter on this list is limited to people who already appear in requests, since Principal can't list all employees per section 29's conservative RBAC — an expected consequence of that earlier decision, not a new gap).
- `/api/StudentLeave` — same shape, scoped by `sectionId` instead of a free employee filter: `GET ?sectionId=&status=` is a class teacher's queue for their own section(s) (self-only, same pattern as Attendance's reads), School Admin sees all. `GET /my` — **added for the Student Dashboard (section 40)**: the calling student's own leave-request history, read-only, self-only, any status.
- `/api/LeaveType?appliesTo=` — feeds the leave-type dropdown for either side (not originally scoped, added as a natural companion).

### Student self-service (added after the original build)
Supersedes the earlier statements above that a Student cannot apply: `POST /api/StudentLeave/my` and `POST /api/StudentLeave/my/{id}/cancel`, both Student logins only. The student id always comes from the token (a student id placed in the request body is ignored); applied_by is the student's user. Validation, the 366-day limit, required reason and the Pending status are exactly the staff path's; the decide endpoint, overlap rules and approval chain are untouched (class teacher of the section, or School Admin). A newly self-applied request appears in the class teacher's existing Student Leave queue and in School Admin's; a teacher of a different section does not see it and gets 403 on decide. Another student's request gets 404 on cancel. The Student sidebar has **My Leave** (own requests, all statuses, newest first, "New Leave Request" dialog, cancel while Pending); the same component is also the Leave tab on Student My Profile (section 46).

### Leave stays separate from Attendance
**Decided, deliberately:** approving a leave request does **not** write to `tb_student_attendance` or touch `tb_class_teacher_assignments`. A class teacher marking the day's attendance sees no automatic change from an approved leave — they still mark Present/Absent manually (a UI hint showing "this student has approved leave today" could be added later as a pure frontend read, no schema change). Confirmed: the attendance row count was unchanged by the leave smoke test; class-teacher assignments only changed via explicit reassignment calls made as part of testing cross-section access.

### Frontend
- `/leave/my` — any employee with a login: apply, cancel a still-Pending request, view own history.
- `/leave/requests` — School Admin/Principal: opens on Pending, approve/reject employee leave, "Record Leave" to apply on behalf of staff, filterable list.
- `/leave/students` — class teacher's (or School Admin's) queue: record and decide student leave for their own section(s).

Student's own leave history is now also surfaced as a widget inside the Student Dashboard (section 40), reading `GET /api/StudentLeave/my` above, rather than a standalone Student-facing page.

### Deployment
Migration `Docs/smss-leave.sql` run against real `smss-db` (backup `smss-db-before-leave.dump` taken first), including `CREATE EXTENSION IF NOT EXISTS btree_gist` — confirmed successful. Smoke-tested against real data: real employee and student leave applied/approved/rejected, the overlap 409 confirmed against a real approved leave, self-decision 403 confirmed for the real teacher, class-teacher-queue scoping confirmed, all test leave data removed afterward, existing data confirmed byte-identical before/after.

**Process note, repeated from Timetable (section 33):** this deployment again briefly swapped a real teacher's password hash to test as them (restored and verified) — a second occurrence, which is what finally made this a standing hard rule rather than a one-off reminder: every future real-db smoke test that needs to act as an existing user must create a throwaway account for that purpose and delete it afterward, exactly as Class-Teacher Assignment and the Attendance deploy did — never touch a real account's credentials, even temporarily, even when it has been reverted cleanly before. The rule has held cleanly through every deployment since (Homework, section 35; the Admission pipeline, section 36; Internal Assessment/Class Tests, section 37; Notice/Communication, section 38; Student Dashboard and Teacher Dashboard, sections 40/41; Subscription & Billing, section 39).

### Build status — COMPLETE
136 backend checks, 0 failures — overlap rejection (touching either end, fully inside, fully containing, back-to-back accepted), concurrency (overlapping approvals, approve-vs-cancel races), cancel-only-while-Pending, required-reason-on-reject (and on-apply), self-decision blocking, class-teacher-reassignment correctly shifting decide rights, and the confirmation that leave stays fully separate from Attendance and Class-Teacher Assignment data. Full regression suite (15 backend scripts including timetable and leave) passes, 0 failures. Frontend: 456 tests/49 files passing, ng build clean. Deployed and confirmed on real `smss-db`. No open items — quota tracking and a Student self-service apply screen are explicitly deferred, not gaps.

## 35. Homework module (publish + view only, v1) — COMPLETE, DEPLOYED

Section 17's Homework workflow, built with a deliberate scope cut: the first half of that workflow (Teacher publishes, Student views) only. Student submission, teacher review, feedback, and marks are explicitly **not** built — that would need a new submission table, file-upload-from-Student handling, and the first genuinely interactive Student screen in the app, and was scoped out up front rather than attempted alongside this simpler flow.

### `tb_homework`
- `homework_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `academic_year_id` BIGINT FK → tb_academic_years
- `class_id`, `section_id` — composite FK to `tb_sections(section_id, class_id)`, same pattern as Class-Teacher Assignment (section 30) and Timetable (section 33)
- `subject_id` BIGINT FK → tb_subjects
- `employee_id` VARCHAR(20) FK → tb_employees — the creating/owning teacher
- `title` VARCHAR(200)
- `description` TEXT, nullable, up to 2000 chars
- `assigned_date` DATE, defaults to today if omitted
- `due_date` DATE — database check: `due_date >= assigned_date`
- `attachment_path` VARCHAR, nullable
- `status_id` BIGINT FK → lut_status — soft delete, same hide-row pattern as every module since Class-Teacher Assignment, not a boolean

**Decided: section, subject, academic year, and owner are immutable after creation.** Update only changes title, description, and the two dates; fixing a wrong section/subject/owner means delete-and-recreate. Unlike Class-Teacher Assignment and Timetable, which preserve a deactivate-old/insert-new history because they're ongoing assignment slots, a homework row is a one-off item with no "who was it before" question worth answering — the simpler rule is the right one here.

### Teacher eligibility — reuses Timetable, not a new mapping table
`ITimetableService.IsTeachingSectionSubjectAsync(schoolId, employeeId, sectionId, subjectId, academicYearId)` — true only if that employee has an **Active** `tb_timetable_entries` row for exactly that section, subject, and academic year (any day/period counts). A cleared slot or a timetable entry from a different academic year correctly doesn't count. A Terminated-but-still-timetabled teacher isn't specially excluded here — they can't log in anyway, same reasoning Timetable (section 33) already uses for its own eligibility check.

**School Admin bypasses the timetable check**, but — **decided after the initial build report** — not the next rule:

**Both Teacher and School Admin must go through Class-Subject Mapping.** A subject must already be mapped to the section's class via the existing Class-Subject Mapping before homework can be created for it, for every creator including School Admin — kept consistent with Timetable's existing enforced rule (section 33) that a class can't get scheduled, or now assigned homework, in a subject it doesn't actually take. Failure returns 400 naming the subject and class (e.g. "Physics is not taught in Class 1. Add it to the class under Class-Subject Mapping first."). An unmapped subject, a subject mapped to no class, and an Inactive mapping are all refused — even for a teacher who has the slot in their own timetable.

**Decided: an admin-created homework row's owner must be an Active teaching employee**, but the admin's choice of owner isn't itself eligibility-checked (no requirement that the named owner actually teaches that section/subject) — the admin is accountable for who they name, same spirit as Timetable's admin-assign path.

### Ownership — stricter than eligibility
Only the **creating teacher**, or School Admin, may update, delete, or change the attachment on a homework row — **not** any other teacher who happens to also be eligible for that same section+subject. Two teachers can share a timetable slot across different weeks/terms in principle, and eligibility alone would let either create homework there, but only the one who actually created a given row can touch it afterward. Confirmed: a second eligible teacher gets 403 on update, delete, and attachment upload/remove for homework they didn't create; School Admin can act on anything.

### Attachment handling — mirrors Employee documents exactly (section 29)
Optional, single file per homework row. Private storage at `{schoolCode}/homework/{homeworkId}/attachment_<timestamp>.<ext>`, never served by direct URL. PDF and common image types only, 5 MB cap, file-signature check (not just extension) — confirmed rejecting a fake PDF, a renamed PNG, an `.exe`, an `.html` file, an empty file, and an oversized file. A second upload replaces the first and deletes the old file; removing the attachment deletes the file and the download then 404s. Download re-checks the caller's visibility into the homework row itself (creating teacher, School Admin, or a student currently enrolled in that section) — confirmed 403 for a student in another section, another teacher, or an ineligible teacher, 401 with no token, 404 cross-school. There's no original-filename column, so downloads are named `homework-{id}.<ext>` rather than the file's original name — accepted as a minor, deferred follow-up, not worth a schema change for v1.

### Endpoints (`/api/Homework`)
- `POST` — create. School Admin (any Active section/subject, subject-to-class mapping still enforced) or an eligible Teacher (per the checks above). 400 on bad dates/lengths/unmapped subject, 403 on an ineligible teacher.
- `PUT /{id}` — update (title/description/dates only). Creating teacher or School Admin only.
- `DELETE /{id}` — soft delete via `status_id`. Same authorization as update.
- `GET /{id}` — single item (not originally scoped, added for convenience).
- `GET /my?sectionId=&subjectId=&from=&to=` — Teacher: homework **they created**, not everything they're eligible for; `from`/`to` filter on `due_date`.
- `GET ?sectionId=&academicYearId=&from=&to=&subjectId=` — School Admin: full list across the school, filterable (the `subjectId` filter wasn't originally scoped, added as a natural addition).
- `GET /section/{sectionId}?academicYearId=&from=&to=` — School Admin only (not Teacher) — every homework item in a section regardless of who created it, for an admin overview distinct from a teacher's own `/my` list.
- `GET /student/my?from=&to=` — Student: homework assigned to their own current section (same roster-sourcing as Attendance, section 31, via `tb_student_enrollments`), across all subjects, read-only, soonest due first. An Inactive enrollment or Inactive student sees nothing; moving sections changes what's visible; previous-year homework is hidden. No submission fields anywhere in this payload. **Also feeds the "upcoming homework" widget on the Student Dashboard (section 40).**
- `POST /{id}/attachment`, `POST /{id}/attachment/remove` — not originally scoped as separate actions, added to make attachment replace/remove explicit rather than folding it into the main update.
- `GET /attachment/{id}` — authenticated download, visibility rule as above.

**Role helper:** `CanManageHomework()` — School Admin or Teacher, same shape as `CanManageEvents()` (section 25) — layered underneath with the eligibility and ownership checks described above. Principal, Accountant, and Guardian get nothing from this module.

### Frontend
- `/homework` — Teacher and School Admin: filtered by Academic Year, Section, Subject; add/edit/delete, attachment upload/download. A Teacher's section/subject choices are pulled from their own `/api/Timetable/my` data rather than duplicating that query.
- `/homework/my` — Student: a read-only card list sorted by due date, with an overdue/due-today/upcoming distinction computed client-side by comparing `due_date` to today (same style as Attendance's present-percentage computation) — no new status column needed.

### Deployment
Migration `Docs/smss-homework.sql` run against real `smss-db` (backup `smss-db-before-homework.dump` taken first). The real school had only one real teacher and no real timetable entries at deploy time, so the smoke test used three throwaway teachers (two eligible for different subjects, one ineligible) against the real Class 1-A and real Mathematics, plus two throwaway students (one in the real section, one in a temporary section) — none of it touching any real account's password, per the hard rule from section 34. Confirmed: eligible-teacher 201, ineligible-teacher 403 naming the subject and class, cross-subject-same-section 403, School-Admin bypass of the timetable check (but not the mapping check — an unmapped subject was refused for the admin too), ownership 403 for a different eligible teacher on update/delete/attachment, attachment upload/download/visibility exactly as designed, student reads scoped to their real section, soft delete removing a row from every list/read/download. Existing data fingerprinted across all 56 pre-existing tables (excluding refresh tokens and the new `tb_homework`, ignoring only `updated_at`/`last_login_at`) and confirmed byte-identical before/after; every throwaway account, enrollment, section, and file created for the test was deleted afterward.

### Build status — COMPLETE
94 backend checks on the test copy (up from 89 before the Class-Subject Mapping fix), 0 failures — eligibility, ownership, date/length validation and boundaries, attachment validation/visibility, student section-scoped reads, soft delete, and the Class-Subject Mapping enforcement added after my review (unmapped-for-admin, mapped-to-no-class, Inactive mapping, removed mapping — each refused). Frontend: 479 tests/52 files passing, ng build clean. Deployed and smoke-tested on real `smss-db`, 0 failures, existing data confirmed untouched. No open items for v1 — original-filename storage, pagination (once a school accumulates a year of homework), and Principal/Guardian read access are explicitly deferred follow-ups, not gaps.

## 36. Admission pipeline — COMPLETE, DEPLOYED (extended, not newly built)

**This is not a new module.** A real admission pipeline — `tb_admissions` (application number, review, approve/reject, a Confirm Admission step that creates the student and assigns a fee structure), live frontend at `/admissions`, 2 real ADMITTED applications — already existed in the codebase before this round. This doc previously, incorrectly, said Admissions (section 10) "is not yet built as a distinct module." That was wrong and has been corrected throughout this doc. The lesson for future sessions: verify the real repo/screens before designing a module from this doc's own "not yet built" claims, especially for anything that's been part of the project a while — this doc can go stale exactly like any other piece of documentation.

I drafted an initial build prompt for a brand-new parallel pipeline before this was caught (by Claude Code's own pre-build investigation, which surfaced the existing `tb_admissions` table and screens before anything got built). Chose to **extend** the existing pipeline rather than build a competing one or build-parallel-then-retire — matches the project's "don't create competing versions of the same concept" rule.

### What already existed (not re-documented in detail here — real schema, not redesigned)
`tb_admissions`: application number (format `ADM{year}NNNN`, restarting each calendar year — 2 real rows exist as `ADM20260001`/`ADM20260002`, both ADMITTED), applicant/guardian intake fields, class applied for, admission type, status (Submitted/Under Review/Approved/Rejected/CANCELLED — Withdrawn uses the pre-existing CANCELLED status, not a new one), review and decision fields, and a **Confirm Admission** step that creates the `tb_students`/`tb_student_enrollments` rows and assigns a fee structure in one action — this is the module's one and only conversion path (see "Decided" below).

### What this round added
- **New `ADMISSION_STAFF` role**, added to `lut_roles` (role id 10 on the real DB) and to the Employee login allow-list (section 29) — an admission-staff employee can now get their own login and run the pipeline, rather than School Admin being the only possible user.
- **Two-tier authorization, new:**
  - `CanManageApplications()` — School Admin, Principal, Admission Staff. Covers create, edit (only while Submitted/Under Review — refused after a decision), move to Under Review, document upload/remove, and all reads.
  - `CanDecideAdmission()` — School Admin, Principal **only**, not Admission Staff. Covers Approve, Reject, and **Confirm Admission** (now gated by this tier too — previously same-school-only, see the security fix below). Admission Staff can run the whole intake/review flow but never makes the final call or converts an Approved application into a student, mirroring how Leave Management (section 34) already keeps "apply" and "decide" as separate powers.
  - A decision requires Under Review first (skipping straight from Submitted is refused, naming the missing step); a decided application can't be edited, withdrawn, or decided again; Reject requires a non-blank reason; both the reject-reason and the "ADMITTED implies a linked student" rules are enforced at the database level, not just in code.
- **New `tb_admission_application_documents` table**, built fresh rather than reusing the older `tb_admission_documents` (which belongs to the pre-existing direct student-creation flow and was left untouched) — mirrors the Employee/Homework documents pattern: private storage, file-signature check, PDF/image up to 5 MB. Frozen (409 on upload) once an application reaches Rejected, Withdrawn (CANCELLED), or Admitted. The document-type master's "applies to" flag only supports STUDENT/EMPLOYEE/BOTH (no ADMISSION value), so admission documents use STUDENT/BOTH Active types — the real DB has one (Aadhaar Card, BOTH), which is sufficient; no change was made to the document-type master itself.
- **Application-number concurrency fix:** numbers were previously max-plus-one with retry-on-collision and no lock. Now uses the same per-school advisory-lock pattern already in use for fee receipt numbers (section 28), with the unique index kept as a backstop. Confirmed: 8 simultaneous submissions produce 8 distinct, gapless numbers.
- **A real, pre-existing security gap, found and closed:** both ways of creating a student record (the admission-confirm path and the separate "Add Existing Student" path) previously checked only same-school membership — **any** logged-in user of the school, including a Teacher or even a Student account, could call Approve, Reject, Confirm, or create-student directly; only the Angular route guard stopped them in the UI. Every Admission endpoint now sits behind one of the two tiers above.

### Decided — the single conversion path
An early draft of this round's build added a second, parallel way to turn an Approved application into a student: a pre-fill screen that opened the existing "Add Student" form with the application's data filled in, plus its own `prefill`/`mark-converted` endpoints. **Rejected and removed** once built: Confirm Admission already existed, was already tested, already in use for both real admitted students, and — unlike the new screen — already assigns a fee structure as part of conversion. Two ways to do the same thing, one of them strictly weaker, is exactly the "competing versions of the same concept" the project rules warn against. The prefill screen, its route, and its `mark-converted`/`prefill` endpoints were deleted before deploying; Confirm Admission is the only conversion path, now properly gated by `CanDecideAdmission()`.

### Student-endpoint hardening (scoped, not a full RBAC redesign)
Closing the security gap above meant touching `StudentController`'s list/get/photo/create-login endpoints, which had no role check at all beyond same-school. Decided to scope this narrowly rather than attempt the still-deferred project-wide RBAC pass (section 25):
- **Student and Guardian login types are now blocked entirely (403)** from the class list, any student's record (including their own), photo upload/remove, create-login, and direct student creation — closing the specific gap that mattered (a Student account reading or acting on another student's — or even their own — record through this surface).
- **Writes (create, photo upload/remove, create-login, direct Add Existing Student) now require School Admin specifically** — matching how every other module in the project gates its writes.
- **Reads for School Admin/Principal/Teacher/Accountant/Admission Staff are unchanged** — still as broad as before (Accountant's existing limited-view logic, section 28, is untouched). Deliberately did **not** attempt to scope Teacher down to "their own students" — that concept doesn't exist anywhere in the app yet, and designing it now would be new scope, not a gap-close.

### Endpoints (under the existing `api/Admission/{schoolId}/...` routes — not renamed)
Create, edit, review, decide (approve/reject), withdraw, list/filter, Confirm Admission, and the four new document endpoints (list, upload, download, remove) on `tb_admission_application_documents`. `mark-converted` and `prefill` do not exist — see "Decided" above.

### Deployment
Backup `smss-db-before-admission-pipeline.dump` (250 KB) taken first. Migration `Docs/smss-admission-pipeline.sql` ran clean — adds the Admission Staff role, four new columns on `tb_admissions`, the new application-documents table, and the new database checks; `reviewed_by`/`approved_by` on the two real pre-existing rows point at a user that no longer exists, so those FKs were added `NOT VALID` rather than forcing a data fix. Smoke-tested against real data: the two real applications (`ADM20260001`, `ADM20260002`) still list and read correctly, linked to `APS001ST001`/`APS001ST002` and their enrollments; Admission Staff confirmed able to manage but not decide; a Teacher, Accountant, and Student account each confirmed 403 on Confirm Admission (previously any of them could); a throwaway Admission Staff login successfully confirmed a throwaway application into a real Class 1-A student; the Student-endpoint hardening confirmed blocking a Student account from the class list, another student's record, its own record, and every write, with reads unchanged for every staff role; document upload/download/visibility and the frozen-after-decision rule all confirmed; 8 simultaneous application submissions gave 8 gapless numbers. Existing data fingerprinted across all 56 pre-existing tables and confirmed unchanged except the expected `lut_roles` row count (9→10) and the two real applications' untouched `updated_at` values. Every throwaway account, application, and uploaded file created during the test was deleted afterward — the hard rule from section 34 (no real account's credentials touched, even temporarily) held here too.

### Build status — COMPLETE
87 pipeline checks on the test copy, 0 failures — both authorization tiers (including 403 on every endpoint for Teacher/Accountant), status-transition rules (skip-review, double-decide, edit/withdraw-after-decision, missing rejection reason), application-number concurrency, document validation/download authorization, and the Confirm handoff under concurrency (6 simultaneous saves of one application producing exactly one student). Full backend regression (17 scripts) passes, 0 failures — including two pre-existing tests fixed along the way (one expected the old, narrower role list; one had a fragile text-based id sort that broke once the new role existed). Frontend: 511 tests across 55 files pass, `ng build` clean. Deployed and smoke-tested on real `smss-db`, 0 failures, existing data confirmed untouched beyond the expected role-count change. No open items — the Enquiry/lead stage and auto-conversion-without-review were deliberately out of scope from the start (see section 10), not gaps.

## 37. Internal Assessment / Class Tests module — COMPLETE, DEPLOYED

Section 16's lighter-weight sibling to formal Examination (which remains unbuilt). Scores a single class test/unit test, with no influence on and no shared tables with the future formal Examination/Report Card module — deliberately kept separate so that building this doesn't create a dependency a future Examination build would have to work around.

### `lut_assessment_type` (global lookup)
- `assessment_type_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `type_name` VARCHAR(50), `type_code` VARCHAR(30)
- `is_active` BOOLEAN
- Seeded: 4 rows — Class Test, Unit Test, Monthly Test, Other.

### `tb_class_assessments` (header)
- `assessment_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `academic_year_id` BIGINT FK → tb_academic_years
- `class_id`, `section_id` — composite FK to `tb_sections(section_id, class_id)`, same pattern as Class-Teacher Assignment/Timetable/Homework
- `subject_id` BIGINT FK → tb_subjects
- `assessment_type_id` BIGINT FK → lut_assessment_type
- `employee_id` VARCHAR(20) FK → tb_employees — the recording/owning teacher
- `title` VARCHAR(200)
- `test_date` DATE — **decided: can't be dated in the future**, since marks are recorded after the test is held, not scheduled ahead of it (this module has no "scheduled but not yet scored" state at all — see the next decision)
- `max_marks` NUMERIC(6,2) — **decided: capped at 9999.99, max two decimal places**, so the database never silently rounds
- `status_id` BIGINT FK → lut_status — soft delete

**Decided (one-step submission, confirmed by me up front): a test only exists in the system once it's graded.** Create always includes the full marks array in the same call — there is no "define the test now, score it later" two-step flow. This keeps the module simple and avoids a partial-entry state to design around.

**Decided: section, subject, class, academic year, and owner are immutable after creation** — exactly Homework's rule (section 35), for the same reason: a one-off item, not an ongoing assignment slot. Update changes title, test_date, max_marks, and re-submits the marks array; fixing anything else means delete-and-recreate.

### `tb_student_assessment_marks` (detail)
- `mark_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `assessment_id` BIGINT FK → tb_class_assessments, ON DELETE CASCADE
- `student_id` VARCHAR(20) FK → tb_students
- `obtained_marks` NUMERIC(6,2), nullable
- `is_absent` BOOLEAN default false
- A database check requires exactly one of `obtained_marks` / `is_absent = true` — never both, never neither.
- Unique: `(assessment_id, student_id)`

**`obtained_marks <= max_marks` is service-layer only, not a DB check constraint** — unlike Homework's single-row `due_date >= assigned_date` rule, this spans two tables (the marks row and its header's `max_marks`), which a plain PostgreSQL check constraint can't reference. Confirmed by a raw-SQL test that the database itself accepts an over-maximum row — this is a known, accepted, documented gap in the DB-level enforcement, not an oversight.

### Roster rule — whole-section coverage, same as Attendance
Both create and update require marks for **every** currently active roster student (sourced from `tb_student_enrollments`, same pattern as Attendance/Homework) — each student gets either a numeric mark or `is_absent = true`. Missing, unknown, duplicate, or since-left student ids are all rejected (400, naming them) with **nothing written**, identical to Attendance's `submit` rule (section 31). A student who later leaves the section keeps their historical result unchanged on a subsequent update to the same test.

### Authorization — mirrors Homework exactly
`CanManageAssessments()` — School Admin or Teacher, same shape as `CanManageHomework()` (section 25), layered with:
- **Eligibility:** a Teacher needs an Active `tb_timetable_entries` row for that exact section+subject+year (`ITimetableService.IsTeachingSectionSubjectAsync`, reused directly from Timetable/Homework — no new mapping table).
- **Class-Subject Mapping, enforced for every creator including School Admin:** School Admin bypasses the timetable-eligibility check but not this one — 400 naming the subject and class, identical to Homework's rule.
- **Ownership stricter than eligibility:** only the creating teacher or School Admin may update, delete, or re-submit marks on a test — a different eligible teacher gets 403, even one who could have created the same test themselves.
- **Owner must be named explicitly when School Admin creates a test** (the school-id login isn't an employee record, same reasoning as Homework's admin-owner rule).

### Endpoints (`/api/Assessment`)
- `POST` — create, full roster + marks required. 400 on an over-max mark, a future date, a bad roster, or a Class-Subject Mapping miss; 403 on an ineligible teacher.
- `PUT /{id}` — update title/test_date/max_marks and re-submit the full marks array. Creating teacher or School Admin only; immutable fields rejected if changed.
- `DELETE /{id}` — soft delete via `status_id`; marks rows are kept, just hidden everywhere alongside the header.
- `GET /{id}` — single assessment with its full marks list.
- `GET /my?sectionId=&subjectId=&from=&to=` — Teacher: assessments they created.
- `GET ?sectionId=&academicYearId=&from=&to=&subjectId=` — School Admin: full school-wide list.
- `GET /section/{sectionId}?academicYearId=&from=&to=` — School Admin only: every assessment in a section regardless of creator, same shape as Homework's admin-overview endpoint.
- `GET /student/my?from=&to=` — Student: their own marks only, across subjects, most-recent-test-first. Returns exactly 8 fields (assessmentId, title, assessmentTypeName, subjectName, testDate, maxMarks, obtainedMarks, isAbsent) — no average, rank, or any other student's data. **Also feeds the "recent results" widget on the Student Dashboard (section 40).**
- `GET /types` — not originally scoped, added to feed the type dropdown.
- `GET /roster?academicYearId=&sectionId=&subjectId=` — not originally scoped, added because Attendance's roster endpoint (section 31) is closed to a subject teacher who isn't the section's class teacher; a teacher building an assessment needed their own way to see the roster they must cover.

Each list item also returns how many students have a recorded row and how many were marked absent — a count, not comparison data, and explicitly not an average or class performance figure.

### Frontend
- `/assessments` — Teacher and School Admin: filters (Academic Year, Section, Subject), a record/edit form showing the section's active roster with a marks field and an Absent toggle per student (toggling Absent disables that student's marks field), delete. A Teacher's section/subject choices come from their own `/api/Timetable/my` data, same pattern as Homework.
- `/assessments/my` ("My Results") — Student: a read-only table of their own test results, most recent test first. (Summarized as a widget on the Student Dashboard too, section 40.)

### Deployment
Backup `smss-db-before-assessments.dump` (257 KB) taken first. Migration `Docs/smss-assessments.sql` ran clean — seeds `lut_assessment_type`'s 4 rows and creates both new tables. Smoke-tested against real data: the real school had 0 real timetable entries and its one real teacher had none, so eligible/ineligible teachers were created as throwaways and given real timetable slots for the test; Physics (a real subject not mapped to Class 1) was used as the real Class-Subject Mapping 400 case, with no need to construct a fake one; the two real students have no known password, so a throwaway student placed in their real section covered the student-view check instead — all consistent with the standing hard rule (section 34). Confirmed: a real eligible teacher created a real Mathematics test covering the section's full real+throwaway roster with one real student marked absent; leaving a roster student out, an over-max mark, and a future date were all refused; an ineligible teacher and a teacher eligible only for a different subject both got 403 (the latter could still fetch that other subject's roster); School Admin bypassed the timetable check but hit the same Physics/Class 1 Class-Subject Mapping 400 as a teacher would; a Principal and a Student got 403 trying to create; a second eligible Mathematics teacher got 403 on update/delete/reading marks for a test they didn't create, while the owner's update succeeded; the throwaway student's own view showed exactly their own two results (12/20 and an absent mark) with no other student's data visible anywhere in the payload; soft-deleting both test assessments hid them from every list, read, and the student view while keeping their marks rows in the database. Existing data fingerprinted across all 56 pre-existing tables, confirmed unchanged beyond the two new (otherwise empty, aside from the lookup seed) assessment tables; every throwaway account, timetable entry, assessment, and mark created for the test was deleted afterward.

### Build status — COMPLETE
86 backend checks on the test copy, 0 failures — eligibility/mapping enforcement (including the School-Admin-bypasses-timetable-but-not-mapping case), roster coverage, around 30 marks-validation cases (over-max, negative, excess decimals, absent-plus-marks, missing marks, bad maximum values, a future date, a blank title), database-level check enforcement (confirming the over-max DB gap is real and as-documented), update/ownership rules, concurrency (6 simultaneous saves of one test leave exactly one complete submission; 5 simultaneous creates produce 5 independent tests), and the student view's exact-own-data-only shape. Full backend regression (18 scripts) passes, 0 failures. Frontend: 528 tests across 57 files pass, `ng build` clean. Deployed and smoke-tested on real `smss-db`, 26 real-data checks, 0 failures, existing data confirmed untouched. No open items — this module was deliberately never linked to the future formal Examination/Report Card module (section 16), which is not a gap, it's the design.

## 38. Notice / Communication module — COMPLETE, DEPLOYED

Section 20's Notice workflow, built. v1 scope decided up front: manual notices only — no automatic fee-due/absent-today alerts (that idea from section 20's original draft needs background-job/scheduler infrastructure the project has never needed before, and is now explicitly separate future work), in-app only (no email delivery), and three broad audience tiers rather than per-class/section targeting.

### `lut_assessment_type`-style tiers, not a lookup table
Audience is a fixed, code-level set of three values — `ALL`, `STAFF`, `STUDENTS_GUARDIANS` — stored upper-case on the notice row itself via a database CHECK constraint, not a separate lookup table (there's no admin-configurable list here, unlike most of this project's other controlled-vocabulary fields).

### `tb_notices` (header)
- `notice_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `title` VARCHAR(200)
- `body` TEXT, up to 5000 characters
- `audience` VARCHAR(20) — CHECK constrained to `ALL`/`STAFF`/`STUDENTS_GUARDIANS`, accepted in any case from the API and stored upper-case
- `created_by` BIGINT FK → tb_users
- `published_at` TIMESTAMPTZ, defaults to `now()` at creation — **no draft/scheduled state**, publishing is immediate on create, the same "don't introduce a partial-entry state" call Internal Assessment (section 37) made for its own one-step-submission rule
- `status_id` BIGINT FK → lut_status — soft delete; a deleted notice 404s for **everyone**, including School Admin and Principal, same as every other soft-deleted record in this project — its `tb_notice_reads` rows stay in the database rather than being cleaned up

### `tb_notice_reads` (per-user read tracking)
- `notice_read_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `notice_id` BIGINT FK → tb_notices, ON DELETE CASCADE
- `user_id` BIGINT FK → tb_users
- `read_at` TIMESTAMPTZ
- Unique: `(notice_id, user_id)`

**Opening a notice marks it read as a side effect** — `GET /{id}` always upserts a `tb_notice_reads` row for the caller, including when School Admin or Principal opens it for management purposes. No separate "mark read" endpoint exists; this is the entire read-tracking mechanism.

### Audience resolution
- `STAFF` matches: any employee login (Teacher, Accountant, Admission Staff, Principal, etc. — anyone with an active `tb_employees` record and an active role) **plus** the School Admin's own school-id login.
- `STUDENTS_GUARDIANS` matches: an active Student login today. **Built forward-compatible for Guardian** — a Guardian login (recognized by user type `Guardian` or the `GUARDIAN` role) would automatically match this tier the moment that login type exists in the project, with no code change needed, the same spirit as how Homework's Student-facing read was built to need no changes later (section 14).
- `ALL` matches everyone.

A notice's audience is always exactly one of the three tiers, never a combination.

### Authorization
`CanManageNotices()` — School Admin or Principal, same shape as `CanManageEvents()` (section 25). **Ownership stricter than eligibility, same pattern as Homework/Assessments:** only the creating Principal, or School Admin regardless of who created it, may update or delete a notice — a different Principal who didn't create a given notice gets 403 on edit and delete, confirmed on real data with two real throwaway Principals. Reading a notice (`GET /{id}` or via `/my`) requires either an audience-tier match or `CanManageNotices()` — so School Admin/Principal can always open/manage any notice regardless of their own personal audience tier, but **`/notices/my` strictly filters to the caller's own resolved tier even for them** — admins use the separate admin list endpoint to see everything else, not `/my`.

### Endpoints (`/api/Notice`)
- `POST` — create (and immediately publish): `{title, body, audience}`. `CanManageNotices()` only.
- `PUT /{id}` — update title/body/audience. Ownership rule above; a different Principal gets 403.
- `DELETE /{id}` — soft delete via `status_id`. Same authorization as update.
- `GET /{id}` — single notice. Audience match or `CanManageNotices()`; 403 otherwise, 404 cross-school or once deleted. Marks the notice read for the caller as a side effect, always.
- `GET /my?unreadOnly=&from=&to=` — for the calling user: notices matching their resolved audience tier(s), with an `isRead` flag per notice, most-recently-published first. `from`/`to` filter on the published day in India time. `unreadOnly=true` filters to `isRead=false`.
- `GET /unread-count` — count of notices matching the caller's tier with no `tb_notice_reads` row yet. Feeds the topbar bell badge; skipped (no call made) for a caller without a school.
- `GET ?audience=&from=&to=` — School Admin/Principal only: the full admin list across the school regardless of audience, filterable.

### Frontend
- `/notices` — School Admin and Principal: filter by audience/date, create (title, body, audience picker), edit, delete, admin list view.
- `/notices/my` — every authenticated school role: their own notices with an unread badge, opening a notice marks it read. Route roles for this page list the school roles explicitly rather than a generic "any authenticated user" check, specifically so Super Admin and any future custom role can't open it — a deliberate tightening added during the build, not an oversight.
- **Topbar bell** (not originally scoped, added as a natural companion): shows the caller's real unread count, a dropdown of the latest 5 unread notices each linking into `/notices/my?open=<id>`, refreshing on every navigation.

### Deployment
Backup `smss-db-before-notices.dump` (270 KB) taken first. Migration `Docs/smss-notices.sql` ran clean, creating both tables. Smoke-tested against real data (31 checks, 0 failures) using throwaway accounts only (a Teacher, two Principals, an Accountant, a Student in real Class 1-A), plus the real School Admin's own known test-school login for publishing — no other real account's credentials were touched, per the standing hard rule (section 34). Confirmed: one real notice published per tier (ALL/STAFF/STUDENTS_GUARDIANS), each visible only to the matching tier(s) (Teacher/Accountant saw ALL+STAFF, Student saw ALL+STUDENTS_GUARDIANS, cross-tier opens gave 403 for non-managers); the unread count for the Student dropped 2→1 after opening the ALL notice and stayed stable on a second open; a Principal could edit/delete their own notice, a second Principal got 403 on both for a notice they didn't create, and School Admin could edit/delete regardless of creator; soft-deleting a notice gave 404 to every role including School Admin/Principal while its read rows stayed in the database. Existing data fingerprinted across all 56 pre-existing tables, confirmed unchanged; both new tables back to 0 rows and every throwaway account/login/role-assignment/refresh-token removed afterward. Not exercised against real data: a cross-school 404 (no second real school login available) — passed on the test copy, accepted as sufficient without a live second-school check.

### Build status — COMPLETE
78 backend checks on the test copy, 0 failures, plus the full existing regression suite (18 scripts) still green. Frontend: 543 tests across 60 files pass, `ng build` clean. Deployed and smoke-tested on real `smss-db`, 31 real-data checks, 0 failures, existing data confirmed untouched. No open items — granular class/section targeting, automatic alerts, and email delivery were all deliberately scoped out up front (see section 20), not gaps.

## 39. Subscription & Billing module (Super Admin) — STAGE 1 & 2 COMPLETE, DEPLOYED

The Super Admin's own business/billing layer — how SMSS charges the schools using it. Architecturally separate from everything else in this doc: every module through section 38 is something a school's own staff use to run that school; this module is exclusively Super-Admin-facing and has nothing to do with any school's internal fee/finance data (section 28's Fee module, section 23's Finance workflow). The biggest single subsystem built in this project's history to date, across several design rounds, and the first module built directly off a long, structured requirements document the user wrote rather than a short feature request.

### Scoping — what this is, and deliberately is not
Decided up front, through several rounds of `AskUserQuestion`: **manual invoice generation** (Super Admin triggers it, no scheduler/background job — the same scheduler-avoidance call Notices made independently, section 20), **informational-only overdue enforcement** (an Overdue status is shown and nothing more; no feature-locking, no account suspension tied to billing), **live user counts at generation time** (billable counts are computed fresh when an invoice is generated, not tracked continuously), and **a single global price list with per-school override** (reversed mid-build from an initial "one global price for everyone" decision, at the user's explicit request, and accommodated by extending the schema rather than redesigning it — see the per-school fields on `tb_school_subscriptions` below).

**A firm, explicit rejection of most of two long external AI-generated advisory documents** the user shared partway through this build, as premature over-engineering inconsistent with this project's stated philosophy (project rule 28 — avoid microservices/event-driven/CQRS/Redis/message brokers/complex DDD unless an actual requirement exists): **not built** — UUID primary keys (this project's PK convention, `BIGINT GENERATED ALWAYS AS IDENTITY`, was kept), payment-gateway integration, a scheduler-driven automated billing engine, tiered feature plans, a full payroll module with statutory deductions, audit-log/MFA/internal-RBAC-tier infrastructure, refunds/credit-notes, and GST/tax handling. **Two genuinely good ideas from those same documents were adopted**: per-student billing (rather than an earlier per-total-user model this build briefly went through and then abandoned, see "A real build/spec mismatch, caught before anything costly" below) and payment allocation across multiple outstanding invoices, reusing the Fee module's own proven `tb_fee_payment_allocations` pattern (section 28) rather than inventing a new one.

### `tb_subscription_pricing` (global price list, versioned)
- `pricing_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `rate_per_student_monthly` NUMERIC(10,2)
- `yearly_discount_percent` NUMERIC(5,2) — applied when a school's billing cycle is yearly instead of monthly
- `trial_days` SMALLINT — how long a newly registered school's auto-created TRIAL subscription (see section 3's registration-hook note) lasts before needing to move to Active
- `is_active` BOOLEAN — only one row Active at a time; changing the price creates a new Active row and deactivates the old one rather than overwriting it, so historical invoices (which lock their own rate, see below) stay explainable against what the price list said at the time.
- `created_at` / `updated_at`
- One real seeded row: ₹20/student/month, 10% yearly discount, 30-day trial.

### `tb_school_subscriptions` (one row per school — the tenant's billing state)
- `subscription_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools, unique — one subscription row per school
- `status` VARCHAR(20) — `TRIAL` / `ACTIVE` / `OVERDUE` / `CANCELLED`
- `billing_cycle` VARCHAR(10) — `MONTHLY` or `YEARLY`
- `trial_start_date` / `trial_end_date` DATE
- `custom_rate_per_student_monthly` NUMERIC(10,2), nullable — **per-school override**, added mid-build when the user explicitly asked for per-school custom terms ("i am charging... another school may be i charged 30 rupees... depends on relations with school"). NULL means fall back to the global `tb_subscription_pricing` rate.
- `custom_yearly_discount_percent` NUMERIC(5,2), nullable — same override pattern for the yearly discount.
- `include_staff_in_billing` BOOLEAN — the explicit staff-inclusion toggle the user asked for alongside custom terms, rather than staff billing being an unconditional given.
- `created_at` / `updated_at`
- One real row: Akshay Public School (the user's own test/demo school), now `ACTIVE`/`MONTHLY` with custom terms (₹50/student/month, 10% yearly discount, staff included) after real dashboard usage.

**Effective rate/discount resolution**: `custom_* ?? global_active_pricing.*` — a school-custom value always wins when set, otherwise the current global Active `tb_subscription_pricing` row applies. This resolution happens at invoice-generation time, not stored redundantly anywhere else.

### `tb_subscription_invoices` (one per billing cycle per school)
- `invoice_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools
- `invoice_number` VARCHAR(50) — school-scoped, sequential, human-readable, same per-school advisory-lock concurrency pattern as Fee receipts (section 28) and Admission application numbers (section 36)
- `period_start` / `period_end` DATE
- `student_count` / `teacher_count` / `staff_count` BIGINT — the live counts captured at generation time
- `billable_user_count` BIGINT — `student_count`, or `student_count + staff_count` depending on `staff_billed`
- `staff_billed` BOOLEAN — **added by Claude Code beyond my original spec, reviewed and approved**: resolves a real ambiguity in `billable_user_count` alone (a school could have `billable_user_count == student_count` either because staff were genuinely excluded, or because it happened to have zero staff that cycle) — a database check constraint ties this flag to the counts so it can't silently drift from what was actually billed.
- `rate_per_student_monthly` / `discount_percent_applied` NUMERIC — **locked at generation time**, the same "historical correctness" pattern as Fee's billed amounts (section 28): if the global or per-school rate changes later, every already-generated invoice keeps the rate it was actually billed at.
- `total_amount` NUMERIC(12,2) — computed from the locked rate/discount and the billable count, never recomputed later
- `created_at`
- Status is **derived, never stored** — computed from this invoice's amount against its allocated payments and `period_end`, the same derived-never-stored pattern as Fee Due status (section 28): Paid / Partially Paid / Overdue / Pending, by the identical logic.
- Two real rows exist under this final per-student/allocation model.

**Generation rule, refined mid-build:** an unpaid invoice only blocks generating **another invoice for the same billing-cycle period** again — not the next cycle. The original spec ("block generation if the previous invoice is unpaid") would have made the whole point of cross-invoice payment allocation impossible, since a school could never have two simultaneously-outstanding invoices to split one payment across. Caught and fixed by Claude Code during the build; reviewed and approved as the correct fix. Generating an invoice for a school with zero billable users (e.g. staff-only billing toggled on but zero billable count resolves to zero) returns 409.

### `tb_subscription_payments` (school-scoped, not invoice-scoped)
- `payment_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `school_id` VARCHAR(100) FK → tb_schools — a payment belongs to the **school**, not to one invoice, precisely so it can be split across several outstanding invoices
- `payment_date`, `amount`, `payment_mode`, `remarks`
- `status` VARCHAR(20) — `Active` / `Voided`, same soft-void-never-hard-delete pattern as `tb_fee_payments` (section 28): voiding reverses the allocations' effect on invoice status, never deletes the payment or its receipt-style number
- `voided_by` / `voided_at` / `void_reason`
- One real payment exists under this model.

### `tb_subscription_payment_allocations`
- `allocation_id` BIGINT GENERATED ALWAYS AS IDENTITY PK
- `payment_id` BIGINT FK → tb_subscription_payments (cascade delete)
- `invoice_id` BIGINT FK → tb_subscription_invoices
- `allocated_amount` NUMERIC(12,2)
- Directly mirrors `tb_fee_payment_allocations` (section 28) — one payment, split across one or more invoices, validated the same way (allocations sum to the payment amount exactly, every invoice belongs to the same school, no allocation can push an invoice past its total). One real allocation exists.

### `tb_subscription_invoices_legacy` (archive table)
Holds exactly one archived row: invoice #16, generated under the original, abandoned per-total-user billing model, confirmed by the user to be their own test data (not a real customer's), and archived **unrepriced** — decided as the correct handling (Option 3 of three offered) rather than repricing it in place (would misrepresent what was actually billed at the time) or migrating it as-issued into the new schema (would corrupt the new model's invariants). The real subscription row is clean going forward; this table exists purely so the number isn't silently lost from history.

### A real build/spec mismatch, caught before anything costly
The first "Stage 1 built and tested" report (109 API checks, 601 frontend tests, all green) turned out to have been built against the **original, pre-correction** per-total-user, one-payment-per-invoice spec — not the corrected per-student-billing-plus-payment-allocation spec given after the `AskUserQuestion` round that settled those two points. Caught by noticing the report itself said "the spec had each payment go against one invoice, so I didn't build it," which directly contradicted what had actually been specified. The push was refused and the user was asked to confirm which version was actually built before proceeding further. Nothing costly was on real data yet at that point (only one empty TRIAL subscription row existed), so the redesign was built fresh against a scratch copy of the database and only then correctly migrated onto the real `smss-db`.

### A live production-data collision, handled safely
Mid-redesign, the real user — acting as Super Admin on the real app — generated a real invoice (#16) against the still-live, soon-to-be-replaced per-total-user schema. The per-student-upgrade migration script **correctly refused to run** rather than silently dropping non-empty invoice/payment tables, exactly the defensive behavior this kind of migration should have. The user confirmed invoice #16 was their own test-school activity, not a real customer's, and chose Option 3 (archive unrepriced, see above) from three offered. This is the behavior to expect and rely on for any future migration that could destructively touch non-empty tables — a refusal here is the safety net working, not a bug to route around.

### Authorization
**Super Admin only, throughout** — the first module in the project that is exclusively Super-Admin-facing rather than scoped to one school. No view/manage/configure three-way split was needed (section 25's `CanViewFees`/`CanManageFees`/`CanConfigureFees` pattern) since there is only one tier of user who can reach this module at all; a single `IsSuperAdmin`-style check gates every endpoint. No school-side role — School Admin, Principal, Accountant, anyone — can read or act on any part of this module; a school's own staff have no visibility into their own subscription/billing data through this API (the frontend shows it nowhere for them either).

### Endpoints (`/api/Subscription*`, Super Admin only)
- Pricing CRUD (creating a new Active row deactivates the previous one).
- Per-school subscription read/update (status, billing cycle, custom rate/discount, staff-inclusion toggle).
- Invoice generation (manual trigger per school/period), invoice list/read.
- Payment recording with allocation (explicit split across invoices, or omit for auto-allocation, same convenience as Fee payments), payment void.
- Dashboard-aggregate endpoint feeding `/dashboard` (see Frontend below) — same dashboard-as-aggregate-endpoint pattern as the Fee Dashboard (section 28), Student Dashboard (section 40), and Teacher Dashboard (section 41): one purpose-built endpoint composing the data, not N round trips.

### Frontend — three pages, not one combined dashboard
The original build combined stats and full tables into a single `/dashboard` page. **Explicit user feedback rejected this** ("i dont like Dashboard UI show only statics here create saprate page for tabular view") and the pages were split, with no further design back-and-forth needed since this was a straightforward UI reorganization, not an architecture question:
- `/dashboard` — stats only (counts, totals, a few headline numbers), each stat card deep-linking into the relevant filtered view on one of the two pages below.
- `/subscriptions` — the full schools-with-billing table (status, cycle, custom terms, staff-inclusion), filterable.
- `/invoices` — the full invoices table, filterable.

**An Angular route-reuse bug found and fixed during this split:** navigating to `/subscriptions?status=OVERDUE` while already on `/subscriptions` with a different filter changed the URL but kept the stale filter, because Angular reuses the component instance across same-route navigations by default. Found and fixed by Claude Code during the page-split work, with regression specs added; both `/subscriptions` and `/invoices` now properly react to query-string changes rather than only full navigations.

### Deployment
Two backups taken across the build (`smss-db-before-subscription-billing.dump`, before the first schema; `smss-db-before-subscription-per-student-upgrade.dump`, before the corrected redesign migration). Both migrations ultimately run against real `smss-db`. `Bootstrap:Enabled = true` was found still on in `appsettings.json` during the build (a leftover the project's own CLAUDE.md flags as a thing to check) and flipped to `false` immediately — no live exposure occurred since a Super Admin already existed, but no reason to leave it on. 132/132 real-data smoke checks passed. Existing data outside the new subscription tables confirmed untouched aside from the user's own genuine real usage (the one real `tb_school_subscriptions` row, its real invoices/payment/allocation, and the correctly-archived invoice #16) — no throwaway-account rule was needed here since every real-data interaction was the Super Admin's own genuine account, not a stand-in for someone else's, so section 34's standing hard rule about never touching another real user's credentials didn't come into play the way it has for every school-side module's deployment.

Kept as **one combined local commit** (`4d7693f`, 55 files — amending through the per-student/allocation redesign, the per-school-terms-plus-staff-toggle extension, a Code-column display fix, and the three-page UI split) rather than preserving the earlier, abandoned per-user-model commit in history — reasoned and agreed: the per-user shape was never pushed to any shared branch, so there's no value in keeping it as a separate, confusing step in the project's permanent history.

### Build status — STAGE 1 & 2 COMPLETE, DEPLOYED
132/132 real-data smoke checks (Stage 1), 0 failures. Full regression suite green. Deployed to real `smss-db`. **Stage 2 (Company Finance — Expense Management, Company Employee/Salary, Financial Overview) is now also complete — see section 42** for the full schema, scoping decisions, and deployment record.

## 40. Student Dashboard — COMPLETE, DEPLOYED

A single aggregate landing page for Student, following the same dashboard-as-aggregate-endpoint pattern established by the Fee Dashboard (section 28): one purpose-built endpoint composing data from existing module services, not a pile of separate round trips and not duplicated query logic. No new tables.

Scoped down from the reference design the user shared, via upfront `AskUserQuestion`: no Half-Day/Late attendance breakdown (Attendance, section 31, is Present/Absent only), no Grade/CGPA concept (doesn't exist anywhere in the app — Internal Assessment, section 37, has no grading scale, just raw marks), no student self-apply Leave (section 34's leave-apply flow stays class-teacher/admin-only), and no Edit Profile from this screen.

### `GET /api/StudentDashboard`
Composes, for the calling student's own record only: an attendance summary (reusing Attendance's existing per-status summary logic, section 31), today's timetable (via the new `Timetable/student/my` endpoint, section 33), recent Internal Assessment results (via `Assessment/student/my`, section 37), upcoming homework (via `Homework/student/my`, section 35), and own leave-request history (via the new `StudentLeave/my` endpoint, section 34). Two genuinely new, narrow endpoints were added to support this (`Timetable/student/my`, `StudentLeave/my`); everything else reuses an existing module's own read.

### Frontend
The Student Dashboard screen (`/dashboard` for a Student login), with a card-height alignment fix applied (`:host { display:flex; flex-direction:column; height:100% }` plus `.card`/`.card-body` set to grow, `align-items: stretch` on the parent grid) — deliberately **not** `::ng-deep` (a project-wide avoidance), confirmed flush across all four desktop card rows via headless-browser height measurement.

### Deployment
Smoke-tested against real data: 44/44 checks, 0 failures, using throwaway `ZZRD*`-prefixed rows (confirmed fully cleaned up afterward), with existing real data confirmed byte-identical before/after. A `Bootstrap:Enabled` and an empty-state-margin item were noted as minor open polish, not blocking.

### Build status — COMPLETE
566 frontend tests, a 55-check API smoke test, `ng build` clean (aside from a noted stylesheet-budget warning, not a failure). Deployed and confirmed on real `smss-db`. No open items beyond the minor UI polish noted above.

## 41. Teacher Dashboard — COMPLETE, DEPLOYED

The same dashboard-as-aggregate-endpoint pattern (sections 28, 40), built for Teacher, with deliberate RBAC discipline: this build specifically avoided widening the Fee module's authorization surface for Teacher just to feed a "Fee Pending" stat, rather than casually adding a new Teacher-facing Fee read that would have made the module's permission surface wider than intended.

### `GET /api/TeacherDashboard`
Composes: teacher details, class-teacher-of (reusing Class-Teacher Assignment, section 30), subjects taught (reusing Timetable, section 33), total students (scoped per the `AskUserQuestion` decision taken up front), present/absent-today counts (reusing Attendance, section 31), and **Fee Pending** — built as a private, internal-only count inside `TeacherDashboardService` rather than exposing or widening any public Fee endpoint for Teacher. No new tables.

**Extended later** (hands-on testing against seeded demo data surfaced the dashboard as too bare) with two more cards, same composition pattern, no new query logic: `upcomingEvents` (next 5, reusing the Academic Calendar's `/upcoming`, section 32) and `recentNotices` (latest 5 for the Teacher's own audience tier — ALL and STAFF — reusing Notice's `/my`, section 38). A failed part of the response is reported without blanking the whole page, same resilience pattern the other dashboards use.

### A real pre-existing RBAC gap found and closed during this build
Precisely because Fee Pending was built as a private internal query rather than a new public Teacher-facing Fee endpoint, the build surfaced that three **existing** Fee endpoints were already, incorrectly, reachable by Teacher: `GET /api/StudentFee/{id}`, `GET /api/StudentFee/{id}/fee-dues`, `GET /api/FeePayment/students/{id}` all returned 200 instead of 403 for a Teacher caller. These should have been `CanViewFees`-gated (School Admin/Accountant/Principal only, section 25) from the start — see section 28's own note on this gap for the full fix description. Closed immediately, as a separate commit from the Teacher Dashboard feature itself, consistent with the project's standing practice (section 25) of fixing a found gap right away rather than deferring it with the rest of the still-pending project-wide RBAC pass. This is the direct payoff of the dashboard's RBAC discipline: building Fee Pending the careful way caught a real leak that a careless "just reuse the existing Fee endpoint" approach would have reinforced instead.

### Deployment
Backend smoke re-run: 42 passed, 0 failed, once a database contention issue (another process holding the test database) cleared. The base dashboard's own commit/deploy status, left unconfirmed in an earlier report, is resolved: both the base dashboard and the later two-card extension are confirmed deployed to real `smss-db` (the extension's own deployment — backup first, throwaway accounts, fingerprint-clean — went out alongside the My Students and My Profile fixes, see section 8).

### Build status — COMPLETE, DEPLOYED
The dashboard itself: built, screenshot-confirmed, backend re-verified (42/42), now confirmed committed and deployed. The Fee-endpoint RBAC fix it originally surfaced: closed, deployed, confirmed on real `smss-db` (see section 28). The Calendar/Notices extension: 8/8 scratch smoke checks, confirmed on real `smss-db`. No open items.

## 42. Company Finance module (Super Admin) — STAGE 2 OF SUBSCRIPTION & BILLING, COMPLETE, DEPLOYED

Stage 2 of section 39's Subscription & Billing module — SMSS's own internal business data (its own staff, expenses, salary payouts, and a simple P&L), architecturally distinct from both a school's own Fees/Finance (sections 23, 28) and from Subscription & Billing's Stage 1 (which bills schools for using SMSS; this module tracks SMSS's own costs).

### Scoping — decided via `AskUserQuestion`, all Recommended options taken
- **Company Employee**: SMSS's own staff, a fully separate table from a school's `tb_employees` (section 29) — no shared schema, no conflation of "SMSS's payroll" with "a school's payroll."
- **Salary**: a simple fixed monthly amount with manual "mark paid" — no deductions, no tax slabs. Consistent with project rule 28 (reject over-engineering not matching an actual requirement).
- **Expenses**: direct logging only, no approval workflow — Super Admin is the only user of this whole module, so an approval chain would have no one to approve against.
- **Financial Overview**: a simple three-bucket P&L — revenue vs. expenses vs. salary payouts, net.

### `tb_company_employees`
Own staff table, fully independent of a school's `tb_employees`. `status_id` is INTEGER FK → `lut_status`, not BIGINT — matching `lut_status.sid`'s existing column type exactly, rather than the project's usual BIGINT PK convention.

### `lut_expense_category` (global lookup)
8 seeded categories.

### `tb_company_expenses`
Direct logging, no approval workflow. Soft-void-never-hard-delete, same pattern as `tb_fee_payments`/`tb_subscription_payments` (sections 28, 39).

### `tb_company_salary_payments`
Flat monthly amount, manually marked paid. Amount **locked at recording time** — the same historical-correctness pattern as Fee billed amounts (section 28) and Subscription invoice rates (section 39): a later change to an employee's `monthly_salary` never rewrites a past payment. A partial unique index (`WHERE status = 'Active'`), same pattern as Class-Teacher Assignment (section 30) and Timetable (section 33), prevents double-paying the same employee for the same month while still allowing re-recording after a void. Salary-month-within-employment-window is enforced; an inactive employee blocks a new payment; a zero-salary guard prevents recording against an employee with no salary set.

### Financial Overview — `GET /api/CompanyFinance/overview`
Dashboard-as-aggregate-endpoint pattern (sections 28, 39, 40, 41) — revenue vs. expenses vs. salary, net. Per-figure date bucketing, no future-dating, 60-month range cap — matching Subscription & Billing's own range-cap convention.

### Authorization
Super Admin only, same `IsSuperAdmin`-style gate as the rest of Subscription & Billing (section 39) — no view/manage split needed, same reasoning as section 39.

### Frontend
Three pages: `/company/overview`, `/company/employees`, `/company/expenses`, plus a Salary History dialog and figure-to-page deep links from the overview — the same three-page split pattern Subscription & Billing itself settled on after user feedback (section 39's Frontend note).

### Known, deliberately untouched item
The new Company Finance employee request DTO initially failed validation on a blank optional email/mobile (should null first, per house rule); fixed in the new DTO only. The pre-existing school-employee DTO (section 29) has the identical gap and was deliberately **not** touched here — a minor UX/validation quirk, not an exploitable security gap, so it doesn't trigger the project's "fix immediately" rule that applies to real RBAC/security leaks (section 25).

### Deployment
Backup `smss-db-before-company-finance.dump` taken first. Migration `Docs/smss-company-finance.sql` applied, confirmed idempotent on a scratch copy before the real run. Real-data smoke: 96/96, 0 failures; all test data fully cleaned up back to 0 rows (aside from the 8 seeded expense categories). Kept as a **separate commit** (`631f546`), on top of Subscription & Billing's `4d7693f` — not amended into it, consistent with the project's one-module-per-commit convention (even though neither commit had been pushed at the time).

### Build status — COMPLETE
96/96 API checks, 682/682 web tests on the scratch build; 96/96 real-data smoke checks on deployment. Deployed and confirmed on real `smss-db`. No open items — the deliberately simple scoping (no deductions/tax slabs, no approval workflow) is the design, not a gap.

## 43. Super Admin Dashboard redesign — COMPLETE, DEPLOYED

A visual and data redesign of the Super Admin's platform-wide dashboard (originally built stats-only alongside Subscription & Billing, section 39), scoped via `AskUserQuestion`: dark sidebar navigation applied app-wide (not just this page; header/topbar and main content stay on the existing light theme), real backend trend-series endpoints built from the start (no mock-data step), and ApexCharts (`ng-apexcharts`) for all charts.

### Backend — extended, not duplicated
Extended the existing `GET /api/SuperAdminDashboard/summary` endpoint rather than building a second, competing aggregate — every pre-existing field is unchanged. Takes optional `from`/`to`, defaulting to the current month to date. New fields:
- Six headline stat cards (Total Registered Schools, Active Subscriptions, Payments Collected, Outstanding Payments, Expenses, Cash Surplus), each with value, previous-period value, and trend %. Revenue/expenses figures are sourced from the Company Finance overview service (section 42) so the two pages can't disagree.
- A fixed trailing-12-month Revenue vs Expenses series and School Registrations series.
- Payment-collection buckets (Paid/Pending/Overdue/Partially Paid), reusing the fee module's existing status precedence order (section 28).
- Latest 10 school registrations and latest 10 transactions.

**Decisions:**
- Previous-period comparison: month-to-date vs. same days of the previous month (capped at that month's length); any other range vs. an equal-length preceding range.
- No trend shown for Active Subscriptions or Outstanding — neither is stored as history, and none was fabricated. Trend is blank (not a divide-by-zero or nonsense %) when the previous period is 0.
- Active Subscriptions = active + overdue ("running" subscriptions) as a % of all schools — a rolled-up headline figure; the Subscription status donut still breaks Trial/Active/Overdue/Cancelled out separately.
- "Subscription Plan Distribution" from the original reference design was **not** built — SMSS has no plan-tier concept (billing is per-student-per-month with per-school overrides, section 39) — replaced with a Subscription Status Distribution donut (Trial/Active/Overdue/Cancelled), using real existing data instead of an invented concept.
- The registrations table's "Plan" column was likewise replaced with Board Type (falling back to School Type) — the real equivalent field.
- No new indexes added (new queries filter on `payment_date`/`created_at`/`expense_date`; row counts are low hundreds-to-thousands); flagged to revisit once volume reaches the tens of thousands (project rule 19 — don't optimize prematurely).

### Frontend
- Sidebar: dark navy theme via new `--sidebar-*` CSS custom properties, applied globally across the app shell (every page, not just the dashboard) — header/topbar and content area stay on the existing light theme and the project's own card library (not Angular Material, matching existing convention).
- Content: six-card stat grid, the two trend charts plus the Subscription status donut, a segmented payment-collection bar with breakdown table, Quick Actions, Alerts & Reminders (reusing existing overdue/renewal/trial figures from section 39), and the two recent-activity tables, all below the pre-existing Upcoming Renewals and Current Pricing panels (unchanged).
- `ng-apexcharts`/`apexcharts` added as a dependency, lazy-loaded with the dashboard route only (~230 kB gzipped).
- Explicitly **not** built this pass: the global search bar, the notifications bell/count (no notification system exists yet), a Download Report button — all deferred rather than stubbed.

### Deployment
Backup `smss-db-before-dashboard-redesign.dump` taken first. No schema change (all source data already existed across `tb_schools`, Subscription invoices/payments, and Company Finance's expense/salary tables) — nothing to migrate. 15-table fingerprint (schools, users, employees, students, enrollments, academic years, fee payments, user roles, subscriptions, pricing, invoices, payments, allocations, `lut_status`, refresh tokens) identical before and after. 19/19 real-data smoke checks, 0 failures — covering auth (401/403), field parity with the pre-existing dashboard, cross-page agreement with Company Finance's net figure, bucket/series parity against independent SQL, latest-10 ordering, range-change chart stability, and the two error-path checks (start-after-end, over-60-month range). Kept as its own separate commit (`e3320d8`), on top of Company Finance's `631f546` — not amended into it or Subscription & Billing's `4d7693f`.

### Build status — COMPLETE
50/50 new-dashboard smoke checks against independent SQL (scratch build), 703/703 web tests, full regression green (Company Finance 96/96 unchanged; Subscription 130/132 — the 2 failures are pre-existing fixture fragility unrelated to this work, assuming an empty billing table that the real-data scratch snapshot no longer satisfies, not a regression from any changed query). Deployed and confirmed on real `smss-db`, 19/19 real-data checks. No open items — the Revenue line's flat appearance against a much larger Expenses spike is expected given the real DB's current thin data (1 school, ₹40 all-time revenue), not a bug.

## 44. School Admin Dashboard — COMPLETE, DEPLOYED

Replaces the "This screen is coming soon" placeholder at `/dashboard` for a School Admin login — the last of the role dashboards left unbuilt (Student section 40, Teacher section 41, Super Admin sections 39/43 all preceded it). Same dashboard-as-aggregate-endpoint pattern throughout: one purpose-built endpoint composing existing services, no new tables.

### `GET /api/SchoolDashboard/summary`  (RETIRED 24 Nov 2026, Stage 1c: removed with its service, DTOs and web page; the School Admin dashboard is `GET /api/Dashboard/school-admin`)
School Admin only (`IsSchoolAdmin`, not opened to Principal/Teacher/Accountant in this pass). Composes, scoped to the caller's school and current academic year:
- Six stat cards: total active students (section rosters for the current year), total active employees (section 29), today's attendance % (section 31), fee collected this month and fee outstanding (both reusing the Fee Dashboard service, section 28), pending admissions (Submitted/Under Review, section 36) — each card links to its module.
- Two trend series: a 14-day attendance line (a day with no marks is a gap, never a false 0%) and a 6-month fee collection bar chart (reusing the Fee Dashboard's existing month-by-month query).
- Alerts: pending employee leave, pending student leave (both section 34), sections missing a class teacher (section 30, no screen to link to yet — same gap section 7/24 already note), fee-overdue count (section 28).
- Panels: next 5 calendar events (section 32), latest 5 notices (section 38), latest 5 admission applications (section 36).
- A failed sub-query reads "Unavailable," never a false 0; empty categories use the existing empty-state pattern.

**Decided: pending-admissions count is not filtered to the current academic year.** An application for a future year still needs staff attention, so narrowing it would hide exactly what the alert exists to surface — kept as an all-years count, consistent with the project's general preference for an operationally useful figure over a narrower "technically scoped" one.

Two small, genuinely new read-only queries were needed (no existing service answers them): a school-wide per-day attendance count (existing Attendance reads are scoped to one section or student at a time; this feeds both the stat card and the trend so they can't disagree with each other), and which academic years a given date window overlaps (needed because the 6-month fee window can cross a year boundary — the Fee Dashboard service is called once per year touched and the monthly figures summed). Nothing else is new query logic; every other figure reads an existing module's own service.

### Frontend
`/dashboard` for School Admin. Reuses `app-chart` (gaining one new optional `[markers]` binding), `app-card`, and `app-table` from the existing component library, with the stat-card grid, alerts panel, and activity tables built as inline markup rather than extracted into shared components (the Super Admin dashboard's own stat-card/alerts/table markup, section 43, was left untouched rather than retrofitted into reusable components) — accepted as reasonable scope, not a regression; worth a shared-component extraction pass later if a fifth dashboard is ever built, not urgent now.

### Deployment
Backup `smss-db-before-school-dashboard.dump` taken first. No migration — every table the endpoint reads already existed. Smoke-tested against real `smss-db` with seven throwaway accounts (an attempt to reuse a real account's password from an old script was correctly blocked, confirming the standing hard rule from section 34 still holds); every figure recomputed from raw SQL and matched; 401 and all six non-School-Admin-role 403 checks passed; all 74 tables fingerprinted identical before/after (ignoring only `updated_at`/`last_login_at`); all throwaway accounts removed afterward.

### Build status — COMPLETE
~90 backend integration checks, 0 failures (authorization, each figure against its source, the 14-day and IST-month-boundary edges, the 6-month window crossing an academic-year boundary, cross-school isolation, a school with no data). Full backend regression (23 scripts) passes with more checks than an untouched HEAD build and no new failures. Frontend dashboard specs pass, `ng build` clean; full frontend regression is 740/743 — the 3 failures are a pre-existing Homework spec hardcoded to a due date now in the past (2026-10-30), unrelated to this change and not yet fixed (worth a follow-up, since the fixture will keep failing until it uses a relative date). Deployed and confirmed on real `smss-db`. Kept as its own commit (`cea1565`), on top of a prior DB-backup commit (`75c92a7`) — not amended into any prior history, not pushed. No open items for v1 — a shared-component extraction for the four dashboards' stat-card/alerts/table markup is a deferred cleanup, not a gap.

## 45. Student ID Card — COMPLETE, DEPLOYED (template system; API restart pending at time of writing)

A read-only, print-oriented feature on top of existing data. **History:** a first version (`0211a97`) shipped one bare landscape design and was rejected as wrong for a multi-tenant product (my miss: I scoped the print format but never asked about design). It was replaced by a template system with per-school branding (`6fabbd3`) and then refined against the user's reference images (`36e8b50`); the design was approved by the user after review. All local commits, not pushed.

### Card format
- Portrait CR80 (54 x 85.6 mm), front and back, like a lanyard badge. **Bulk:** A4 sheets, 3 x 3 cards with crop marks and gutters; each sheet's front page is followed by its own back page, with backs mirrored for long-edge duplex (verified by rendering and decoding QR codes on all six templates).
- **Six templates**, code constants (not a lookup table): `classic-blue`, `teal-geometric`, `red-curve` ("Bold Curve"), `playful-blob`, `modern-navy`, `formal-classic`. Original vector artwork inspired by the user's reference images; nothing copied from them. Each template has default primary and secondary colours that a school can override. Label/value rows use the colon-aligned style of the references; contact lines use text labels, not icons.
- **QR payload** is a plain reference only, `<school code>:<admission number>`: no student id, phone, name or URL, and no public verification endpoint. Aadhaar is never printed. Text colour is picked by luminance so any brand colour stays readable; long names and addresses wrap or shrink.

### School settings (one row per school, so a migration was needed)
Table `tb_school_id_card_settings` (as built; check the migration for the exact column list): selected template, primary and secondary colours (database check for `#rrggbb`), tagline, website, email, principal signature (PRIVATE storage, validated like other documents), terms text, and show/hide flags for DOB, address, blood group and mother's name. No row means defaults (classic-blue with the template's default colours), so existing schools worked with no setup. The settings table is already migrated on the real `smss-db`.

### Endpoints and screens
- Single card PDF and section-wise bulk (standard envelope, PDF as base64 plus `noPhoto` and `excluded` lists with reasons, cap of 100 cards per request, current academic year, inactive students excluded and listed), unchanged from the first build, now rendering the school's selected template.
- A preview endpoint renders any template to PNG with the school's colours and settings (built-in dummy data or a chosen student), using QuestPDF's image generation.
- **ID Card Settings** screen under School Setup (School Admin only): live front/back preview gallery of all six templates, template selection, colour pickers with live re-render, signature upload, tagline/website/email, terms text, toggles, Save. "Download ID Card" on the student profile and "Print ID Cards" on the Students list use the selected template.
- **Authorization: School Admin only** (settings, preview and printing); school derived from the token; other schools 404, other roles 403, anonymous 401.

### Libraries
QuestPDF 2026.9.1 (PDF, image preview) and QRCoder 1.8.1 (MIT). **QuestPDF Community licence:** free for organisations under USD 1M annual gross revenue (also charities, academic institutions, open-source; excludes public-sector entities and publicly traded companies); source-available, not OSI open source; 90-day transition to a paid licence if eligibility is lost. SMSS qualifies today as a small commercial SaaS; a business decision to revisit near the threshold. The ID card, the monthly attendance PDF (section 31) and the future report card PDF depend on it.

### Known notes
- The Classic Blue back QR is 11.2 mm to fit its footer curve; it decodes reliably in tests but should be confirmed with a printed card and a normal phone camera, and the caption kept at least 3 mm from the trim edge. Enlarge it (dropping the caption) if scanning is slow.
- Devanagari (Hindi) names were tested with a dedicated render; confirm with a real Hindi-named student before relying on it.
- The references' photos, building artwork and icon glyphs were not reproduced.

### A real privacy finding, not yet fixed
**Student photos are not in private storage.** They are saved to the public uploads folder and `profile_photo_url` is a public `/uploads/...` URL; only employee documents, homework and admission documents (and the new principal signature) use private storage. My original brief assumed otherwise, wrongly. The PDF embeds the image through `IFileStorageService.OpenUpload` (added with a path-traversal guard), so the cards create no new URL, but the exposure of children's photos behind a publicly requestable URL predates this work and is still open. **Decided follow-up: move student photos to private storage behind an authenticated read endpoint and migrate existing files, as its own separate small fix** (same "close a found gap immediately, as its own commit" practice as sections 25, 28 and 41).

### Deployment and tests
First version: 33/33 scratch smoke, 776/776 frontend. Template version: 107/107 scratch checks (including duplex mirroring and QR decoding on all six templates), 18 real-database checks on the refined build, 0 existing rows changed in the fingerprint, throwaway accounts deleted. The legacy suites and frontend tests were not re-run after the final template refinement (only rendering code changed), so a full re-run is advisable before any push. **Process slip:** a real student photo from `uploads/` was briefly staged into a commit and unstaged before anything left the machine; `36e8b50` contains only the two template files. The `uploads/` folder is still untracked and should be added to `.gitignore` (section 46).

A round of hands-on testing against two seeded demo schools (Little Angels School, Green Hills School — built via a scripted real-API seeding run, not raw SQL) surfaced three more Teacher-side gaps, since closed: no screen for a Teacher to see their own class's students (**My Students**, section 8), no self-profile view for any employee login (**My Profile**, section 8, `GET /api/Employee/me`, section 29), and a too-bare Teacher Dashboard, now extended with Calendar and Notices cards (section 41). A fourth reported item — a Teacher apparently unable to record Internal Assessment marks — was investigated and found to be neither a data gap nor a reproducible bug; most likely the module's existing "every student needs a mark or an Absent tick before save" validation being misread as a failure, pending confirmation from the actual on-screen message if it recurs.

## 46. Hands-on testing round 2 — sidebar, My Leave, Student My Profile, Student leave, Attendance Report — COMPLETE, DEPLOYED (API restart pending at time of writing)

Five fixes from a School Admin and Student walkthrough of the seeded demo schools, each its own commit, no schema change anywhere, not pushed: `c7c5106` (Students sidebar group), `a0fc4bc` (My Leave for logins with no employee record), `6451886` (Student My Profile), `74fe2ac` (Student self-service leave), `e31ad33` (Monthly Attendance Report). The five commits were rebuilt once so the menu-expectation spec (`app.routes.spec.ts`) is correct at every commit, not only at the end.

1. **Students sidebar group:** a collapsible group built on the Employees group's mechanism, containing Students, My Students, Admissions, Add Existing Student and Student Leave, filtered per role (School Admin sees four children, Teacher sees My Students and Student Leave, Admission Staff and Principal each see only Admissions, which then renders flat). It auto-expands when the current route is inside it. Presentation only: route access is unchanged.
2. **My Leave for School Admin:** the school login (user type School Id, tied to `school_id`, no employee record) can never use My Leave, so the nav item is hidden for it and a direct visit shows one calm notice with no API call, no toast and no Apply button. The frontend decides by the login's user type, not a role-name guess, so an employee who also holds the School Admin role is still type Employee and keeps My Leave.
3. **Student My Profile:** `GET /api/Student/me`, Student logins only (403 for everyone else, 404 if the record is missing), school and student from the token; the older Student endpoints stay 403 for students (section 36's lockdown was not loosened), same self-only pattern as `GET /api/Employee/me` (section 29). Returns only name, photo, class, section, roll no, admission no, academic year, gender, DOB, blood group, contact, address, category if present, and guardians; never Aadhaar, login id, fee or admission fields. Page `/my-student-profile`, linked from the Student sidebar and the user menu, read-only. **Tabs built:** Student Details, Attendance (the existing year summary, not a per-day view) and Leave. Fees, Exam, Library, bank and previous-school sections from the user's reference were deliberately not built: those modules or fields don't exist.
4. **Student self-service leave:** see section 34. One component is both the My Leave page and the Leave tab.
5. **Monthly Attendance Report:** see section 31.

### Verified
Backend scratch smoke: 18/18 for `/Student/me`, 38/38 for self-service leave, 48/48 for the report; frontend 825 tests across 86 files, `ng build` clean with no new budget warnings; legacy backend suites show the same failing checks before and after (compared against a build of `36e8b50`), no new failures. Real `smss-db`: backup first, throwaway accounts only (no seeded password touched), 15/15 checks, 0 existing rows changed, throwaway users and leave requests removed, no migration. Not exercised: the Guardian role (the seed has no Guardian logins), and the class-teacher-allowed path of the report on the real database (the real class teachers' logins are off-limits; covered on the scratch copy).

### Findings and deferred items (not fixed in this round)
- **`Bootstrap:Enabled` is `true` again in the committed `appsettings.json`** (first found and flipped in section 39). It should be `false` in committed config, with a development-only override if it is ever needed. Open.
- **`/missing` has no holiday or Sunday awareness** and probably lists Sundays and school holidays as unmarked days. Making it holiday-aware is cheap (one holiday query plus an early return for Sundays and holidays in `GetMissingAsync`, about 15 lines); what it returns on a Sunday today has not been verified. Open.
- **Student Attendance tab** shows the year summary only; a per-day or monthly student view would need a new self-scoped endpoint (the monthly report's logic could be reused).
- **Further sidebar grouping**, proposed but not built: an Academics group (Timetable, Mark Attendance, Attendance Report, Homework, Assessments), a Communication group (Notices and My Notices), School Profile under School Setup, and possibly a Leave group. Decision pending.
- `smss-api/smss-api/uploads/LAS-DDN-2026/` (real uploaded photos) is untracked and not in `.gitignore`; the demo seeding script under `scripts/` is also untracked.
- A frontend spec (`school-dashboard-format.spec.ts`) failed to load in 2 of 5 per-commit runs while the backend regression ran at the same time, then passed alone every time; likely resource contention, untouched.

**Status check:** every module identified in the original roadmap discussion — Class-Teacher Assignment, Attendance, Employee Management Stage 1, Academic Calendar, Teacher Timetable, Leave Management, Homework, the Admission pipeline (extended rather than newly built, section 36), Internal Assessment/Class Tests, and Notice/Communication — is complete and deployed to real `smss-db`. Beyond that original list, this round of work also delivered the Subscription & Billing module (section 39, both stages — Stage 2/Company Finance is section 42), all four role dashboards (Student/Teacher sections 40–41, the Super Admin redesign section 43, School Admin section 44), the Teacher-side fixes, the Student ID Card with six templates and per-school branding (section 45), and a second round of walkthrough fixes: Students sidebar group, Student My Profile and self-service leave, and the Monthly Attendance Report (section 46), all built on top of existing modules with no new tables except Company Finance's and the ID card settings table. **Next planned:** Examination Stage 5b (remaining report card designs and GRADES-mode flow), then a password-reset feature (there is no reset or forgot-password today), bulk fee assignment and bulk Create Login for imported students, and Guardian login. Examination Stages 1 to 3 and 5a are built (section 16 and the design doc). A security incident was found and cleaned up on 6 to 7 Nov 2026 (public repo with committed secrets and dumps; see design doc section 17); items below marked as resolved there are no longer open. **Still open, in rough priority order:** (1) `Bootstrap:Enabled` is `true` in committed `appsettings.json` (section 46); (2) student photos are in public storage (section 45), ideally fixed before the Report Card work adds more student-facing PDFs; (3) the API restart in Visual Studio for the ID card template build and the five section 46 commits; (4) `/missing` has no Sunday/holiday awareness (section 46); (5) whether `git push` has been run for any of the unpushed local commits (Subscription `4d7693f`, Company Finance `631f546`, dashboard redesign `e3320d8`, School Admin dashboard `cea1565`, ID card `0211a97`, `6fabbd3`, `36e8b50`, the five section 46 commits, plus the Teacher fixes); (6) add `uploads/` to `.gitignore` and track the demo seeding script; (7) the pre-existing Homework spec's hardcoded-past-date failure (section 44); (8) a doc-sync gap between this file and the local `Docs/roles-workflow.md` (the local file's section numbering has drifted, and sections 42 to 46 exist only here); (9) the known-and-accepted gap that a Teacher can still read any student's full record via the older `GET /api/Student/{schoolId}` endpoints (section 8, deferred per section 25); (10) a decision on further sidebar grouping (section 46). The next module to tackle after the Report Card flow will need to be chosen fresh rather than picked off any existing roadmap list.

## 47. School finance, stages 1 and 2: salary and payroll — BUILT, NOT DEPLOYED (script 33, scratch only)

| | School Admin | Accountant | Principal and everyone else |
|---|---|---|---|
| See salaries and payroll | yes | yes | no |
| Set, revise, void a salary | yes | no | no |
| Mark a salary paid (single or bulk) | yes, own included | yes, not their own | no |
| Void a payment dated this month | yes | yes, not their own | no |
| Void a payment dated in an earlier month | yes, with reason | no | no |

- A salary is a history of revisions (amount + effective from). A revision is never edited, only voided with a reason. Salary is optional on the employee form; payroll shows "salary not set".
- One active payment per employee per month (database index). The amount is locked on the payment; a different amount than the salary needs a note. No automatic pro-rating.
- No future month or payment date. Months outside joining..leaving are not payable. Inactive or departed without a date of leaving = blocked; On Leave is payable.
- Bulk mark-paid saves each salary separately and reports every row.
- Closed academic years do not block finance. No period lock.
- Screens: employee form and employee page (salary), Finance > Payroll (`/finance/payroll`). No mobile screens.


## 48. School finance, stage 3: expenses and other income — BUILT, NOT DEPLOYED (scripts 33 and 34, scratch only)

- School Admin and Accountant record, edit and void; everyone else (Principal included) has no access.
- Categories belong to the school: suggested names are created with a new school (same transaction) and on first use for older schools; renamed or switched off, never deleted. No "Salary" expense category (payroll covers it).
- No approval step. Amount, date, mode and category are locked: only description and reference can be edited. A mistake is voided with a reason; an entry dated in an earlier month only by the School Admin.
- Vouchers `EXP-yyyy-nnnn` and `INC-yyyy-nnnn`, never reused. The same submit sent twice saves one entry.
- An expense can carry up to 3 bill files (PDF or image), kept privately.
- Closed academic years do not block finance. Screens: Finance > Expenses (`/finance/expenses`), Finance > Other Income (`/finance/income`). No mobile screens.


## 49. School finance, stage 4: transactions and cash book — BUILT, NOT DEPLOYED (script 34, scratch only)

- School Admin and Accountant only. The Principal's totals-only view is the reports stage.
- Transactions: one read over fee receipts, salary payments, expenses and other income (nothing is copied). A fee receipt shows as separate fee, late fee and tax lines that add up to the receipt. Voided lines are hidden unless asked for and are never in a total. A notice says when lines of the period were voided after it ended.
- Cash book per day: opening, cash received and paid, deposited to bank, withdrawn from bank, closing; other modes shown apart. The School Admin sets the opening cash and its date; before that (or before the date) balances show as not available, never 0. A balance below zero is shown with a warning.
- Bank deposits and withdrawals (`TRF-yyyy-nnnn`) are neither income nor expense and are not in the transactions list. Void with a reason; earlier month: School Admin only.
- The earlier-month rule is for finance entries. Fee receipt voids are unchanged.
- Screens: Finance > Transactions (`/finance/transactions`), Finance > Cash Book (`/finance/cash-book`). No export or print yet.

## 50. School finance, stage 5: reports and the Accountant's finance figures — BUILT, NOT DEPLOYED (no schema change; needs scripts 33 and 34)

- Finance > Finance Reports (`/finance/reports`). Two views: financial year (April to March, the default) and academic year (the one chosen in the top bar). No free date range: that is the Transactions list. Cash basis; voided entries are in no figure.
- School Admin and Accountant: totals (fees, late fee, tax on fees, other income, salaries, other expenses, net cash movement), month by month, by category, the salary register (salaries paid in the period, by payment date) and CSV exports of all three, built in the browser like the other report exports.
- Principal: the totals only, with one salary total. No breakdown, register or export. With fewer than 3 salary payments in the period (either year view), salaries, total expense and net cash movement show "—": all three, because either of the last two gives the salary total away.
- A notice says when entries dated in the period were voided in a later month, and names the months.
- An empty year says so; it never shows another year's money. A new year with nothing in it is empty.
- The Accountant's dashboard gains: money in and out today, net cash movement this month, cash in hand, salaries unpaid this month, salary not set. A part that cannot be read says Unavailable.

**CSV exports of the books (8 Dec 2026):** Transactions (the whole filtered list), Cash Book (the day) and Payroll (the month), School Admin and Accountant like the screens, built in the browser.

## 51. School finance, stage 7: salary slips — BUILT, NOT DEPLOYED (no schema change; needs script 33)

- One slip = one paid salary (one employee, one month). "Salary slip" on a paid Payroll row and on each salary register row; a preview with Print / Save as PDF (the browser's own, no server PDF, no email).
- Header from the school's record (name, address, phone, email). Amounts are the ones locked on the payment, so a later salary revision changes nothing. Employee name and designation are the current ones.
- Only for a paid, not voided salary. School Admin and Accountant only; an employee has no view of their own slip in v1.
- Stage 6 (refunds, and the earlier-month void rule for fee receipts) is section 54.

## 52. School Admin dashboard: expense, salary and net tiles — BUILT, NOT DEPLOYED (no schema change; needs scripts 33 and 34)

- "Expenses this month" / "Expenses this session": recorded expenses plus salaries paid, by the date paid, voided entries left out; the salary part on its own line. Month = the current month inside the viewed academic year (the year's first or last month when today is outside it). Session = every date of the viewed year, the same figure as Finance Reports for that academic year.
- "Net this month": all money in (fees, late fees, tax on fees, other income) minus those expenses.
- None recorded reads "No expenses recorded"; figures that cannot be read say "Unavailable" and the rest of the dashboard still loads.
- School Admin only (web and mobile app). No other dashboard carries these figures; the Principal reads finance totals in Finance Reports, with the under-3-salary-payments rule.

## 53. Drivers are employees — BUILT, NOT DEPLOYED (script 35; needs script 33)

- Every driver has an employee record under the same id: Non-Teaching, designation "Driver" (cannot be renamed or deactivated), department "Transport". Dashboards and the Employees "Drivers" filter use that designation.
- Add Driver (School Admin) takes first / last name, date of birth, date of joining and an optional salary. The salary is write-only; it is read, revised and paid through School finance (School Admin, Accountant). No driver response carries it, and a driver login sees no salary and no other employee.
- A driver drives, shows on the live map and signs in only while the employee is working AND the driver record is Active. Deactivating the employee (or Resigned / Terminated / Retired) ends the duty session and signs the driver out. Deactivating on the Drivers page keeps them employed and payable.
- A driver gets no staff login and keeps designation and type. Drivers receive staff notices and can apply for their own leave through the API (no screen yet).
- Billing: drivers count as staff where "include staff in billing" is on (accepted by the owner, 8 Dec 2026).

## 54. School finance, stage 6: fee refunds and the salary-slip snapshot — BUILT, NOT DEPLOYED (needs scripts 33, 34 and 36)

- A refund is money paid back for a fee payment: its own money-out entry (`RFD-` voucher), recorded and voided by the School Admin only, with a reason. It never changes the payment, its allocations, its receipt or the student's dues (to make a fee payable again: void the payment and collect it again).
- The amount can never exceed the payment's total (fee, late fee and tax) minus its Active refunds; partial refunds add up; parallel refunds queue on the payment row.
- A payment with an Active refund cannot be voided (void the refund first); a voided payment cannot be refunded.
- Refunds appear as money out in Transactions, the cash book (Cash), the finance reports ("Fee refunds", inside total expense and net) and the dashboards; voided refunds are in no figure. The Principal's totals show the refunds line; the "—" salary rule is unchanged.
- Voiding a fee receipt dated in an earlier month needs a School Admin (and a reason), like every other finance entry.
- Salary slips print the name and designation as they were when the salary was paid.
- Design, differences and decisions: `Docs/school-finance-design.md`.
