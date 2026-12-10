# Feature lock for every school module: report for approval (10 Dec 2026)

Investigation only. No code, script or database was changed. Based on reading the code on branch `10Dec`; nothing was run.

## 1. Sidebar items, codes and effects of a lock

20 codes: the 7 that exist and 13 new ones. "New" defaults are open.

| Area | Code | Sidebar items (and other views) | Default | What breaks elsewhere when locked |
|---|---|---|---|---|
| Students | `STUDENTS` (new) | Students, Admissions, Add Existing Student, Import Students; teacher's My Students; also Student Documents, Parent details, Duplicate parents, parent accounts | open | No new student can be added, so Attendance, Fees, Homework and the rest work only for students already there. **Fees are collected on the student's page** (decision A) |
| Students | `PROMOTION` | Promotion | open | No year rollover: existing students cannot be enrolled in the next year, so no attendance or fee billing for them |
| Students | `STUDENT_LEAVING` | Student Leaving | open | A leaver cannot be recorded: stays on rosters, billed, reminded and counted in your subscription. Transfer Certificates then cover only earlier outcomes |
| Students | `SECTION_CHANGE` | Change Section | locked | None. The history card on the student page hides |
| Students | `TRANSFER_CERTIFICATES` | Transfer Certificates | locked | None |
| Fees | `FEE_SETUP` (new) | Fee Setup (Types, Structures, Concessions, Tax Types, Late Fee); "assign missing fees" in Academic Setup | open | **A new school can never finish setup** (decision B). A new year gets no fee structures, so its students get no fees. Transport billing needs the Transport fee type |
| Fees | `FEES` (new) | Fees (Dashboard, Class-wise, Concessions given, Late fee report); student page Fees tab; teacher's Fee Status; student's My Fees; parent's Fees tab | open | No collecting, voiding or receipts. Dues are still generated at admission and promotion. Accountant dashboard is nearly empty; fee cards hide on other dashboards and the student list. Finance gets no new fee income or refunds. Fee reminders (decision C) |
| Fees | `FINANCE` | Finance | locked | As today: salary fields hide; a payment with a refund cannot be voided |
| Academics | `TIMETABLE` (new) | Timetable, teacher's My Timetable; student and parent timetable. Periods stay (School Setup) | open | **Teachers can post homework, class tests and exam marks only for what the timetable says they teach.** Existing timetables still count, but a new school or new year has none |
| Academics | `ATTENDANCE` (new) | Mark Attendance, Attendance Report; parent and student attendance | open | Attendance cards hide on dashboards. Report cards that take attendance automatically get no new figures |
| Academics | `HOMEWORK` (new) | Homework, My Homework, parent's Homework tab | open | None |
| Academics | `ASSESSMENTS` (new) | Assessments, My Results; mobile Marks tabs | open | Results card hides on the student dashboard |
| Academics | `EXAMINATIONS` | Examinations, My Report Cards; parent's Exams and Report cards | locked | As today |
| Staff | `EMPLOYEES` (new) | Employees | open | No new teachers or staff logins, so class teachers, timetable and payroll cannot take new people. Existing logins keep working |
| Staff | `LEAVE` (new) | My Leave (staff and student), Leave Requests, Student Leave; parent's Leave tab | open | Pending-leave alerts hide on dashboards |
| Communication | `NOTICES` (new) | Notices, My Notices; the top-bar bell; parent and mobile notices | open | Notice cards and unread counts hide |
| Communication | `CALENDAR` (new) | Calendar; parent's calendar | open | Upcoming events hide on dashboards. The attendance report keeps saved holidays, but no new ones can be added |
| Transport | `TRANSPORT` (new) | Transport (Areas, Vehicles, Drivers); transport on the student page | open | **Students already on transport keep being billed and cannot be removed** while locked. Live tracking has nothing new to show |
| Transport | `LIVE_TRACKING` (new) | Live Dashboard; the driver app; student's My Bus | open | The driver app cannot start a trip |
| Operations | `INVENTORY` | Inventory | locked | None |

**Never locked:** Dashboard, School Profile, School Setup, My Profile (student and employee), sign-in and password. Super Admin menu items are not school modules.

**Shared codes:** Mark Attendance with Attendance Report; every leave screen under `LEAVE`. Live Dashboard gets its own code so you can sell tracking separately.

## 2. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| A | `STUDENTS` locked but `FEES` open: how is a fee collected? | The student list and profile stay readable; adding, editing, admissions and imports are refused. Same idea for other shared reads (below) |
| B | `FEE_SETUP` locked: the setup checklist requires fee types and a structure per class before students, employees or transport can be added | Skip the two fee steps when `FEE_SETUP` is locked |
| C | `FEES` locked: send the daily fee-overdue reminder to parents? | Stop it for that school |
| D | What does "Trial all" do to features already open? Applied to everything, the school **loses on that date modules it had for good** | "Trial all" touches only features currently locked. Open ones are left alone |
| E | A trial ends on a feature that is open by default: locked, or back to default? | Locked (a school row overrides the default). The confirmation says so |
| F | Add a "Use default" button to remove a school's override? | Yes. Without it a school can never follow the default again |
| G | "Lock all" includes Students, Employees and Fees | Yes, as asked, with the confirmation listing what stops |

## 3. How it would work

**Previous decision:** a school row can only open a feature. **New decision:** a row forces it open or locked; with no row, the default applies. **Reason:** per-school locking of default features. **Impact:** `tb_school_features` gets `is_enabled`.

**Previous decision:** every endpoint of a feature is refused. **New decision:** for the new modules, screens and all writes are refused, but a few reads that other modules need stay open: student list, profile, search and photo; a teacher's own timetable lessons and sections; class roster; employee names and photos; the fee preview on admission forms. **Reason:** without them, locking one module breaks another. **Impact:** each exception is named in a test, so none is added by accident.

**Script 39** (idempotent, take a `pg_dump` first):

- adds `is_enabled` (existing rows become true) and the 13 codes with `is_default = TRUE`;
- allows a "reset" action in the audit table;
- tidies any ended trial row on Promotion or Student Leaving, which today is ignored but would lock the school under the new rule;
- so existing schools see no change.

**Card:** grouped by the areas above, with Unlock all, Lock all and Trial all (each confirmed), the per-feature buttons, and a warning that names affected modules before a lock. One audit row per feature changed.

**Mobile:** the teacher, student, parent and driver apps all need tabs hidden and a new release. Installed apps would show the refusal message.

**Size:** much bigger than the first round. Most open screens, all five dashboards and all four mobile apps are touched. I would build it in this order and test after each step: database, API and rule; card and menu; hiding on dashboards and shared screens; mobile.
