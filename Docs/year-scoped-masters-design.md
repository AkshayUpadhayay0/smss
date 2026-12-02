# Year-scoped setup screens — audit and design (2 Dec 2026)

Status: DESIGN ONLY. Nothing built, no database touched, no code changed. Written from a read of the code and `Docs/` on branch `30_nov`.
**Not verified by running anything.** Every "today" statement below comes from reading code; none was exercised against a database or the browser. The real database was NOT queried (the year-name finding in section 4 is from code and Docs, see there).

Requirement (owner): every school-owned setup screen shows data for the academic year being viewed (the top-bar selector). Switching to a year where nothing is set up shows an empty state with a "Copy from previous year" action. Years never overlap. School registration asks for the current academic year and creates it, marked current, in the same transaction as the school.

Basis: `Docs/academic-year-config-design.md` (S1 to S7), `Docs/student-year-promotion-design.md`, `Docs/viewing-year.md`.

## Decisions (2 Dec 2026) and build status

Owner decisions: (1) the Classes page lists only classes offered in the viewed year, with an "All classes" toggle; (2) "Add class" offers the class in the **viewed** year and is blocked when that year is closed; (3) registration year: **warn, do not block,** when today is not inside the year; January to December years are allowed; the name is "YYYY-YY" when the year spans two calendar years and "YYYY" when it sits inside one, and the client never sends it; (4) **no rename script** (the real database has no years now), the name format is enforced on create and edit only, a bad name is a clear 400; (5) transport area fees and the late-fee rule stay school-level, but must be traced fully (a change must never alter dues, fee items, late-fee rows or payments already generated or paid; snapshot if it can, prove with a test if it cannot); (6) calendar copy is an optional, **unchecked** part of the year copy, dates shifted by the year difference, shown in the preview.

**My defaults for the questions you did not answer (overrule any of them):** 3 (previous year) = the school's latest year that starts before the viewed year; 9 (wizard defaults) = every part ticked except fee structures and calendar, as today; 10 (roles) = Principal and Accountant only read setup, Teacher and the other roles keep working on the server's current year; 11 = the masters listed there stay school-level; registration start year limited to this year plus or minus one (a hard rule, only the "today inside the year" check is a warning); the span of a year must be 300 to 400 days.

**Round 1 (done, 2 Dec 2026): Stage 1 plus the hazard fix of Stage 4.**
- Registration: `CreateSchoolRequest.currentAcademicYear { startYear, startDate?, endDate? }`; the server derives the name (`AcademicYearRules`), creates the year (Active, current) in the **same database transaction** as the school, login, role and trial subscription (`SchoolRegistrationRepository.AddSchoolWithAdminUserAsync`: two saves inside one transaction, because the year row needs the school row first); any failure rolls everything back (proved against a real database with a trigger that makes the year insert fail). The response carries `academicYearName` and `warnings`.
- Name rule on `POST/PUT /api/AcademicYear`: the name must equal the name derived from the dates (400 with the expected name otherwise). The web modal shows the generated name read-only and sends it.
- Setup routes that used to fall back to the current year now **require** `academicYearId` (400, no lookup of any default year): `GET/POST /api/ClassSubjects`, `POST /api/ClassSubjects/bulk`, `GET/POST /api/Timetables`, `GET /api/Timetable/class/{sectionId}`, `GET /api/ClassTeacher/check`. One test per route. The Class-Subject Mapping page now follows the viewing year and sends it.
- **Still defaulting to the current year on purpose, to be handled in the stages named:** class and section **create** offer the new row in the current year (Stage 3: the viewed year); Import Masters offers in the current year (Stage 3); `GET /api/Timetable/lookups` (shared with the homework and assessment forms, which are current-year data entry), `GET /api/Timetable/my` and `/teacher/{id}` (read by roles without the selector), fee and student services that resolve the current year for data entry. Not changed in this round.
- Not done in this round (later stages, unchanged order): summary endpoint and empty states, Classes and Sections screens, the Academic Setup / Timetable pickers following the viewing year, fee-structure list, report-scheme copy, calendar copy, the late-fee and transport-fee tracing, the empty-year sweep.

**Round 2 (3 Dec 2026), Stage 2: the setup summary and the shared empty state (done).**
- `GET /api/AcademicYear/{id}/setup-summary` (School Admin and Principal; the school comes from the token; another school's year is the same 404 as a missing one): what the year has set up (classes and sections offered, subjects mapped, fee structures, class teachers, timetables, bell-schedule assignments, report schemes, events: Active rows of that year only) plus the previous year (the latest year of the school that STARTS before it, by date) and what that year has. Read-only; no migration. The golden endpoint file gained exactly this one line.
- Web: `<app-year-empty-state area="..." [yearId]>` (in `school-setup/components`): "Nothing set up in 2027-28 yet", what the previous year has, **Copy from previous year** (opens the existing year-copy wizard with this screen's part ticked and the previous year chosen: `initialParts` / `initialSourceId` on the wizard), the screen's own actions through projection; a closed year only explains; it shows nothing while loading, when the year has data, or when the summary could not be read. Report schemes have no copy part yet, so their card only explains.

## 0. Summary of the design (and what I agree with)

1. **Your assumption is right: do not duplicate the class master per year.** `tb_classes` and `tb_sections` stay school-level. The per-year layer already exists: `tb_academic_year_classes` and `tb_academic_year_sections` (offerings, with capacity), `tb_class_subjects` (per class per year), class teachers, schedules, timetables, fee structures, report schemes. What is missing is that most **screens** do not read that layer for the viewing year.
2. **The year layer is mostly built; the gap is the screens.** Of the year-scoped data, only 13 web files follow the viewing year today (admission list, attendance report, three dashboards, three fee reports, report schemes list, student list, section list, academic-year list, dashboard year bar). The Classes page, the Class-subject page, the Fee-structure list, the Timetable, the Calendar and Academic Setup ignore the global selector.
3. **Fee-structure copy already exists.** The design doc's "known gaps: copy fee structures to a new year" is stale: Stage 4a-1 (commit `47892fc`) added it as the `FEE_STRUCTURES` part of the S7 year copy, with a uniform percentage increase, every line starting on the target year's first day, skip-if-the-class-already-has-one. It is unchecked by default in the wizard. So there is no fee-structure copy to propose; section 3 lists what is still missing from the copy.
4. **One new read-only endpoint powers every empty state:** `GET /api/AcademicYear/{id}/setup-summary` (counts per area for that year, plus the "previous year" to copy from). Empty states and the Copy button then work the same on every screen.
5. **Registration creates the current year in the same `SaveChanges` as the school** (section 4). Year names get ONE format enforced by the server (section 4).

## 1. Every school-owned master and setup screen

Classification: **(a)** already year-scoped and follows the viewing year; **(b)** should be year-scoped but is not; **(c)** must stay school-level. "Empty year" = the viewed year has no configuration for that screen.
"Own picker" = the screen has its own year dropdown that ignores the global selector (counts as (b) for the screen, even though the data is per year).

| # | Screen / master (route) | Table(s) | Today when the viewed year has nothing (from code) | Class |
|---|---|---|---|---|
| 1 | **Academic years** (`/school-setup/academic-year`) | `tb_academic_years` | Lists every year. It is the year list itself. | (c) |
| 2 | **Classes** (`/school-setup/classes`) | `tb_classes` (school), offering in `tb_academic_year_classes` | The page calls `GET /api/Classes` with **no year**, so it lists every class of the school whatever year is viewed. The API already supports `?academicYearId=` (only classes offered and Active in that year) but the page never sends it. "Add class" offers the new class in the **current** year only (`OfferClassInCurrentYearAsync`), not the viewed one. Empty message is "No classes yet. Add your first one". | **(b)** screen; table stays (c) |
| 3 | **Sections** (`/school-setup/sections`) | `tb_sections`, `tb_academic_year_sections`, class teachers | Follows the viewing year (own control synced to it). The API returns only sections offered in that year, so an empty year gives an empty list; the message ("No sections yet. Add classes first…") is not year-aware and there is no copy action. Class teacher assignment is read-only in a non-current year. | (a), needs empty state |
| 4 | **Subjects** (`/school-setup/subjects`, generic lookup list) | `tb_subjects` | Lists every subject of the school. Subjects are names; they reach a year only through the class-subject mapping. | (c) |
| 5 | **Class-subject mapping** (`/school-setup/class-subjects`, older page) | `tb_class_subjects` (has `academic_year_id`) | The page sends **no year**. `ClassSubjectService.ResolveYearAsync` then defaults to the **current** year (logged as "call without an academic year"). So the page always shows and edits the current year, whatever year is viewed. Creating a mapping: not traced. | **(b)** |
| 6 | **Academic Setup** (`/school-setup/academic-setup`): offerings, subjects, schedule assignments, year copy | `tb_academic_year_classes/sections`, `tb_class_subjects`, `tb_section_subject_overrides`, `tb_academic_year_schedules`, `tb_year_copy_log` | Own year picker (all Active years, defaults current). An empty year shows every class and section unticked ("not offered"). This is where offering and copying are done today. | data (a); picker **(b)** |
| 7 | **Class teachers** (Sections page) | `tb_class_teacher_assignments` (year, history) | Per year, follows the viewing year. An empty year shows every section with no teacher. | (a) |
| 8 | **Bell schedules and periods** (`/school-setup/periods`) | `tb_period_schedules`, `tb_periods` (no year column); assigned to a year in `tb_academic_year_schedules` | School-level named schedules, listed whatever the year. The per-year part is the assignment (row 6). | (c) |
| 9 | **Timetable** (`/timetable`) | `tb_timetables`, `tb_timetable_entries` (year) | Own year picker, defaults to the current year, ignores the global selector. Many drafts per section per year, one active. | data (a); picker **(b)** |
| 10 | **Document types** (`/school-setup/document-types`) | `tb_document_types` | School-level list. | (c) (admission requirement, same every year) |
| 11 | **ID card settings** (`/school-setup/id-card`) | `tb_school_id_card_settings` | School-level design. The card prints the current year (`StudentIdCardService`, falls back to the text "2026-27" if there is no current year). | (c) |
| 12 | **Notification settings** | `tb_school_notification_settings` | School-level. | (c) |
| 13 | **Employee designations / departments** | `tb_employee_designations`, `tb_employee_departments` | School-level lists. | (c) (staff structure, not per year) |
| 14 | **Employees** (`/employees`) | `tb_employees` | School-level; no year column. Class teacher and timetable rows are the per-year part. | (c) |
| 15 | **Fee types** (`/fee-setup/fee-types`) | `tb_fee_types` | School-level names and flags. Amounts live in structures. | (c) |
| 16 | **Fee structures** (`/fee-setup/fee-structures`) | `tb_fee_structures` (year), `tb_fee_structure_details` | The list calls the API with **no year** (`GET /api/FeeStructure`), so it lists **every year's** structures in one table with a "Academic Year" column. It does not follow the viewing year and has no empty state per year. The builder has its own year dropdown (Active years). | data (a); list **(b)** |
| 17 | **Fee concessions** (`/fee-setup/fee-concessions`) | `tb_fee_concessions` (school); given to a student in `tb_student_fee_concessions` (year) | The definitions are school-level; each grant carries its year (decision 5 of the promotion design). Names are snapshotted onto payments. | master (c); grants (a) |
| 18 | **Tax types** | `tb_tax_types` | School-level, snapshotted onto payments. | (c) |
| 19 | **Late fee rule** (`/fee-setup/late-fee`) | `tb_school_late_fee_rules` (one row per school) | School-level, no year. A change applies to dues of **any** year that are still unpaid (not traced: I did not confirm whether late fee is computed live or stored per due). | (c), see question 8 |
| 20 | **Grade scales** | `tb_grade_scales`, `tb_grade_scale_bands` (no year column) | School-level. A scheme refers to a scale; published report cards are immutable snapshots. | (c) |
| 21 | **Report schemes** (`/examinations/schemes`) | `tb_report_schemes` (year), `tb_report_scheme_classes` (year), terms, exams, subjects | List follows the viewing year (own picker removed). Empty year = empty list. `POST /api/ReportScheme/{id}/clone` already copies a scheme **into another year**, shifting dates by whole years and skipping classes already in another scheme. | (a); copy exists per scheme |
| 22 | **Report-card settings, activity areas** | `tb_school_report_card_settings`, `tb_report_activity_areas` | School-level look and areas. | (c) |
| 23 | **Exam schedule, marks entry, results, class report** | via the scheme's year | Year comes from the scheme. | (a) |
| 24 | **Calendar: events and holidays** (`/calendar`) | `tb_school_events` (year column, inside the year's dates) | Shown by month/date window; the API accepts an optional year and otherwise filters by date. An event must fall inside one academic year. No copy action exists. | data (a); no copy |
| 25 | **Homework** | `tb_homework` (year) | List has its own optional year filter (not converted); writes use the current year. | data (a); filter kept |
| 26 | **Assessments** | `tb_class_assessments` (year) | Same as homework. | data (a); filter kept |
| 27 | **Attendance** (mark, report) | `tb_student_attendance` (year) | Report follows the viewing year; marking is data entry on the current year. | (a) |
| 28 | **Admissions** | `tb_admissions` (year) | List follows the viewing year (server asked for that year's applications). | (a) |
| 29 | **Students, promotion, leaving, section change** | `tb_student_enrollments` (one row per student per year) | Student list follows the viewing year. | (a) |
| 30 | **Student fees: items, dues, structure** | `tb_student_fee_items`, `tb_student_fee_structure`, `tb_fee_backdating_log` (year) | Per year; fee dashboards and reports follow the viewing year. | (a) |
| 31 | **Transport: areas, vehicles, drivers** | `tb_transport_areas` (has `transport_fee`), `tb_vehicles`, `tb_drivers` (no year column) | School-level. The per-year part is the student's assignment `tb_student_transport` (year). The area's fee is one rate; see question 6. | master (c); assignment (a) |
| 32 | **Leave** | `lut_leave_type` (global), requests dated | Not year-scoped. | (c) |
| 33 | **Notices** | `tb_notices` (school, audience, published date) | Not year-scoped. There is **no notice category table**. | (c) |
| 34 | **Inventory** (items, suppliers, categories, stock) | `tb_inv_*` | School-level; stock is continuous across years (the inventory design doc has no year concept). There is **no library module** in the code. | (c) |
| 35 | **School profile, WhatsApp sender, subscription** | `tb_schools`, `tb_school_whatsapp_senders`, `tb_school_subscriptions` | School-level. | (c) |
| 36 | **Import masters** (`/school-setup/import-masters`) | `tb_classes`, `tb_sections` | Creates the catalog classes with a section "A" and offers them in the current year only (promotion design section 5, item 10). | (c) with the same "current only" pitfall |

**Correction to my earlier answer in this session.** I answered "which school-owned masters have an academic year column" by grepping whole entity files, and several files hold more than one table. Re-done per table (parsed from the `[Table]` attributes): the tables with an `academic_year_id` column are `tb_academic_year_classes`, `tb_academic_year_schedules`, `tb_academic_year_sections`, `tb_academic_years`, `tb_admissions`, `tb_class_assessments`, `tb_class_subjects`, `tb_class_teacher_assignments`, `tb_fee_backdating_log`, `tb_fee_structures`, `tb_homework`, `tb_report_scheme_classes`, `tb_report_schemes`, `tb_school_events`, `tb_section_subject_overrides`, `tb_student_attendance`, `tb_student_enrollments`, `tb_student_fee_concessions`, `tb_student_fee_items`, `tb_student_fee_structure`, `tb_student_transport`, `tb_timetable_entries`, `tb_timetables`. **`tb_transport_areas`, `tb_vehicles`, `tb_grade_scales`, `tb_grade_scale_bands` and `tb_period_schedules` have NO year column** (I wrongly listed the first three). Subjects, classes, sections, fee types, departments, designations, tax types and document types have none either, as stated.

## 2. The (b) items: what changes

No schema change is needed for any (b) item. All the year columns and offering tables exist. The work is API reads, a few write defaults, and screens.

| # | Item | Proposed change | Migration | Risk to existing data |
|---|---|---|---|---|
| 2 | **Classes screen** | Web: pass the viewing year to `GET /api/Classes?academicYearId=`; list = "Offered in {year}". A toggle "All classes of the school" shows the master list (needed to see the class chain `next_class_id`, inactive classes, and classes not yet offered). Empty state: "No classes in 2027-28 yet" with **Copy from previous year** and **Offer existing classes** (opens Academic Setup on that year). API: "Add class" offers the new class in the **viewing** year (new optional `academicYearId` on create; default stays current for old callers), refused for a closed year. | None | Low. Reads change, rows do not. Do not hide inactive classes in history screens. |
| 5 | **Class-subject mapping page** | Web: send the viewing year. API: stop defaulting (see section 5, pitfall 1): the year becomes required on this route. Better: retire the old page and open the existing per-year subject setup in Academic Setup (it already takes an explicit year). | None | Low. Today's page edits the **current** year while the header may say another: that is the actual hazard being removed. |
| 6 | **Academic Setup picker** | Initialise its year from the global viewing year (a deep link `?year=` also works), keep the control. | None | None |
| 9 | **Timetable picker** | Same: initialise from the viewing year. Show the empty state "No timetable in 2027-28" with Copy (the S7 `TIMETABLES` part creates drafts). | None | None |
| 16 | **Fee-structure list** | Web: send the viewing year to `GET /api/FeeStructure?academicYearId=`; drop the "all years" table (or keep it behind "All years"). Empty state with **Copy from previous year** (preselects the fee part and asks for the increase %). Builder defaults its year to the viewing year. | None | Low. Pure read change. |
| 3 | **Sections empty state** | Year-aware message and the same Copy / Offer actions. | None | None |
| 24 | **Calendar** | Optional (question 7): add a `HOLIDAYS_EVENTS` copy part that shifts events by whole years, like the scheme clone. | None | Low |
| 21 | **Report schemes** | Add a `REPORT_SCHEMES` copy part that calls the existing clone logic for every scheme of the source year (skip schemes whose classes are already in a scheme of the target). | None | Low: published report cards are snapshots and are never touched. |

Not changed (stay school-level, reasons in the table above): classes and sections tables, subjects, fee types, tax types, concessions definitions, late fee rule, grade scales, bell schedule masters, departments, designations, employees, document types, transport masters, inventory, notices, leave types, school profile.

**Why not year-scope the late fee rule or the transport area fee?** They are the two school-level values that could silently change what an old year owes (late fee computed live, area fee used when a student is assigned). That is an owner decision, so they are in the questions (6 and 8) and are NOT in the build plan until you decide.

## 3. Empty state and "Copy from previous year"

**Shared pieces (one build, used by every screen)**
- `GET /api/AcademicYear/{id}/setup-summary` (School Admin, Principal; school from the token, the year must belong to it): `{ year, isCurrent, isClosed, previousYear: { id, name } | null, counts: { classesOffered, sectionsOffered, subjectsMapped, feeStructures, classTeachers, timetables, schedulesAssigned, reportSchemes, events }, copiedFromPrevious: [part, ...] }`. "Previous year" = the school's latest year whose start date is before the viewed year's start (not an id order). It never returns another school's year.
- Web: one `<app-year-empty-state>` component: title ("Nothing set up in 2027-28 yet"), what exists in the previous year (from the summary, "2026-27 has 12 classes, 31 sections"), and the buttons below. A viewed **closed** year shows the empty state read-only (no copy, no add). A viewed year with data never shows it.
- The **Copy from previous year** button opens the existing year-copy wizard with the source set to the previous year, the target set to the viewing year, and the parts preselected for that screen (Classes: classes and sections; Fee structures: fee structures with the increase box; Timetable: timetables; Class teachers: class teachers; Subjects: subjects). The wizard already previews (the real code, then rolls back), needs a confirm flag, takes the per-school lock, never overwrites, never creates a master and logs one row in `tb_year_copy_log`. Nothing in this design changes those rules.

**Per screen**

| Screen | Empty state shows | Buttons |
|---|---|---|
| Classes | "No classes offered in {year}" + what the previous year had | Copy from previous year (`CLASSES_SECTIONS`) · Offer existing classes · Add class |
| Sections | same, sections | Copy · Offer existing sections |
| Class-subject mapping / Academic Setup subjects | "No subjects mapped in {year}" | Copy (`SUBJECTS`) |
| Class teachers | "No class teachers in {year}" | Copy (`CLASS_TEACHERS`) |
| Bell schedules (assignment) | "No schedule assigned" | Copy (`SCHEDULES`) |
| Timetable | "No timetable in {year}" | Copy (`TIMETABLE`, drafts only, as today) |
| Fee structures | "No fee structures in {year}" | Copy (`FEE_STRUCTURES`) with the % increase |
| Report schemes | "No report schemes in {year}" | Copy (new `REPORT_SCHEMES` part) |
| Calendar | none (it is a date view) | Copy (new part, only if you want it, question 7) |

**What the copy covers today, and what is missing**
Today (S7 plus Stage 4a-1): classes and sections offerings with capacity, fee structures (+ uniform %), subjects and section exceptions, bell-schedule assignments, class teachers, timetables as drafts.
Missing, in my order of usefulness: (1) report schemes with their terms, exams and subjects (the clone exists per scheme, no bulk part); (2) calendar events and holidays (shifted by whole years); (3) transport: nothing carries `tb_student_transport` and the promotion preview blocks if a student already has transport in the target year, but I did not trace whether promotion re-creates a student's transport row, so students may need their route re-assigned; (4) per-student concessions are deliberately **not** carried (decision 5 of the promotion design); (5) homework, assessments and attendance are activity, not setup, and are never copied.

## 4. School registration

**Current behaviour.** `RegisterSchoolAsync` creates school, contacts, login, role and a trial subscription in one `SaveChanges`. It creates **no academic year**. The School Admin must add one after login (the onboarding step "Add the academic year"; the first year created becomes current and auto-offers existing classes and sections).

**Proposed.**
- Request: `CreateSchoolRequest` gets `currentAcademicYear: { startYear (required), startDate?, endDate? }`. The client **never sends the name**: the server builds it as `"{startYear}-{(startYear+1) mod 100:D2}"`, for example `2026-27`.
- Dates default to 1 April of `startYear` to 31 March of `startYear+1` when omitted, and are editable on the form. Validation (server is the authority, mirrored in the web form): start before end; the span is between 300 and 400 days; `startYear` between (this year − 1) and (this year + 1); the dates fall in `startYear` and `startYear+1` as the name says. Whether the year must contain today is question 4.
- Server: the repository adds a `TbAcademicYears` row with `IsCurrent = true`, Active status resolved by name (never an id), linked to the school (navigation, so EF inserts the school first) in the **same `SaveChanges`** as the school, user and subscription (`AddSchoolWithAdminUserAsync`). If anything fails, nothing is saved (one transaction, as now). No classes exist yet, so there is nothing to offer.
- Constraints already in the database cover the rest: one current year per school (`uq_tb_ay_one_current`), no overlap among Active years (`ex_tb_ay_no_overlap`), a current year can never be closed, unique name per school.
- The onboarding step "Add the academic year" is already satisfied for new schools; it stays for older schools that have none.
- **Subscription billing.** Billing counts Active enrolments in the **current** year (`CountBillableUsersAsync`). A new school now has a current year with 0 students, so invoice generation answers "no active students yet, nothing to bill" instead of the old "no current academic year, ask the school to set one". Trial dates are independent of the year. Choosing a year at registration therefore also fixes which year is billed. Documented, no code change beyond the message.
- **Purge script.** It discovers tenant tables from the catalog (every table with a NOT NULL `school_id`), so `tb_academic_years` is already covered. Test: a school registered with a year is fully removed and its year row with it.
- **Tests (new):** year created, current, correct name and default dates in the same save; bad year or dates refused with nothing saved; the request cannot supply a name; a failure after the school insert rolls the year back too (DB test); a registered school's login can create classes and they are offered in that year (end to end, scratch DB); purge removes the year; web form default dates and generated name preview.

**Why the real database has two name formats (from code, not from the database).**
`CreateAcademicYearRequest.YearName` is free text with only `Required` and a 20-character limit; the server has **no format rule** on create or edit. The web modal's placeholder reads `e.g. 2026-2027`, which invites the long form, while the dashboards, the code comments, the demo data and the transfer-certificate script use `2026-27`. The Docs record it: `Docs/smss-st-4a-dryrun.sql` says that on the demo database the Little Angels school has `2026-27 -> 2027-2028`. So: the first year was typed in the short form (demo seed), the second through the form's placeholder in the long form. I did not query the database, so I cannot say which other rows differ.

**Proposed enforcement (create and edit, server and web).**
- Server: `YearName` must equal the generated name for the year's start date, `^\d{4}-\d{2}$` with the second part = (first + 1) mod 100. On create and update the server **rejects any other value** (400, "Year names look like 2026-27"). Better still: the server derives it and ignores a client name.
- Web: the modal replaces the free-text box with a start-year field and a read-only generated name; the placeholder is fixed.
- Existing rows: a one-time idempotent `RUN-ME` script lists rows that do not match, rewrites `20YY-20ZZ` to `20YY-ZZ` where the two years are consecutive, and **stops and lists** anything it cannot map (a name with a typo, a school whose year spans an unusual range). It checks the per-school unique name before renaming. Risk: `year_name` is read live by receipts, reports and dashboards (they will show the new text), while **transfer-certificate snapshots and published report cards keep the old text** (frozen). I do not propose rewriting those. This is question 5.

## 5. Pitfalls

1. **Current-year defaults.** Services that fall back to the current year when no year is passed (found by grep; not all traced): `ClassSubjectService` (logged default), `ClassService`, `ClassTeacherService.Check`, `FeeSectionStatusService`, `FeeBackdatingService`, `FeeRepairService`, `StudentFeeService`, `StudentDashboardService`, `StudentImportService`, `StudentTransportService`, `SubjectSetupService`, `StudentIdCardService`, dashboards, attendance, report marks, section change, promotion, `MasterImportService`. The setup screens in this design must pass an explicit year, and the design doc's own follow-up ("remove the default-current-year fallback") is done here for the setup routes only (Stage 4). Data-entry screens keep writing to the current year and keep the viewing-year banner.
2. **"Add" in a non-current year.** Today a new class is offered only in the current year, and `Import Masters` does the same. If the owner is viewing 2027-28 and adds a class, it must be offered in 2027-28 (Stage 2), otherwise the new class "disappears" from the page they are looking at.
3. **Two different "remove" actions must not be confused.** *Remove from this year* (un-offer; guarded when the year uses it) is not *Deactivate class* (master, guarded when in use in an open year). Screens must label them differently.
4. **Homework and assessment lists** keep their own optional year filter (teachers use them) and send `null` = every year. Left as is; only the School Admin screens that choose a year follow the selector.
5. **Roles without a selector** (Teacher, Student, Guardian, Driver, Store Keeper, Admission Staff) always work on the server's current year. Nothing in this design changes that. The empty-year requirement is about School Admin setup screens (and the Principal's read-only views).
6. **Mobile and parent screens.** The mobile app source has no `academicYear` references (only its tests mention it): it reads what the server resolves (current year or the child's enrolment year). The parent (Family) endpoints resolve a year per child. No change; unverified on a device.
7. **Reports.** The fee dashboard and reports reject a missing year (400) and already follow the viewing year; with a year that has no fee structure they show zeros and the existing empty note. I did not run an empty year through every dashboard, so "would not crash" is **unverified**: Stage 8 adds a smoke pass with a scratch school that has a second, empty year.
8. **ID cards print the current year**, and fall back to the literal text "2026-27" if the school has no current year. After Stage 1 every new school has a current year, so this fallback only matters for older schools; I would change it to an error message in a later cleanup.
9. **The viewing year is the admin's choice and can be a closed year.** Add and copy buttons must be disabled with a reason ("2025-26 is closed"), reads still work.
10. **A school with no year at all** (older schools) still needs the existing onboarding step. The setup-summary endpoint answers `previousYear: null`, and the empty state offers "Add academic year" instead of Copy.
11. **Subscription billing count** follows the current year (documented already). Setting a different year as current changes the billed count.
12. **Unique and ordering rules are unchanged:** one current year, no overlap among Active years, copy never overwrites, the class chain `next_class_id` is school-level and not affected.

## 6. Build plan (small stages, each with tests; I recommend this order)

| Stage | Content | Main tests |
|---|---|---|
| **1. Registration creates the year, one name format** (DONE 2 Dec 2026, no rename script by decision) | `CreateSchoolRequest.currentAcademicYear`; server builds the name; year row in the same transaction; server-side name rule on create/edit; web: Super Admin form field with generated name, default dates and the "today is not inside the year" warning; Academic-year modal derives the name. | unit: service builds, defaults, refuses, rolls back; DB: atomicity (forced failure keeps nothing), a registered school can offer a class in its year; web: form and modal specs |
| **2. Summary endpoint + shared empty state** | `setup-summary` endpoint (read-only) and `<app-year-empty-state>` with the previous-year rule; Copy button opens the wizard prefilled. | tenant isolation (another school's year is 404), previous-year rule, closed year read-only, role gate |
| **3. Classes and Sections screens** | Classes page follows the viewing year (offered / all toggle), "Add class" offers in the viewing year, sections empty state, copy and offer actions. | API: create with year, closed year refused, default unchanged; web: empty state, add in a non-current year appears |
| **4. Subjects, class teachers, Academic Setup, Timetable pickers** (hazard part DONE 2 Dec 2026) | Class-subject page sends the viewed year and the setup routes no longer default (done, see above); still to do: Academic Setup and Timetable initialise from the viewing year; empty states with Copy. | the no-default path answers 400 on each setup route (done); pickers follow the selector |
| **5. Fee structures** | List follows the viewing year; empty state; Copy with the % box; builder defaults to the viewing year. | list filter, copy prefilled, existing 4a copy tests stay green |
| **6. Exams: report schemes copy** | New `REPORT_SCHEMES` part reusing the clone logic. | copies terms, exams, subjects; skips taken classes; never touches published cards; idempotent |
| **7. Calendar copy (only if you want it) and the late-fee / transport-fee decisions** | `HOLIDAYS_EVENTS` part; per-year rate tables only if you decide yes. | date shift, inside-year check |
| **8. Empty-year sweep** | Scratch school with a second empty year: every screen, dashboard, report, student and mobile endpoint opened once; fix whatever crashes or shows another year's data. | the sweep itself becomes an API-level test list |

Stages 1 and 2 are independent of the rest; 3 to 6 each ship alone.

## 7. Questions I need you to decide

1. **Classes page default.** The page lists only classes offered in the viewing year, with a toggle "All classes of the school" (needed to manage the class order and next class and to see classes not yet offered). Is that OK, or do you want the master list on a separate screen?
2. **Add class in a viewing year.** It creates the class and offers it in the **viewed** year (not the current one), and is blocked in a closed year. OK?
3. **Previous year.** The year to copy from is the school's latest year that starts before the viewed one. OK, or should the admin always pick the source?
4. **Registration year.** Must the chosen year contain today (hard rule), or only warn? Allowed start year range (this year ±1)? Do any schools run January to December (then the name would be "2027", not "2027-28")?
5. **Rename existing year names** ("2027-2028" to "2027-28"): allowed? Frozen transfer certificates and published report cards will keep the old text.
6. **Transport area fee.** Keep one school-level fee per area (today), or a fee per year? Today a student's fee items are copied at assignment time (I did not trace the exact moment).
7. **Calendar.** Copy events and holidays to a new year (shifted by whole years)? Or leave the calendar manual?
8. **Late fee rule.** Keep one rule per school (a change can touch unpaid dues of older years: not traced), or make it per year?
9. **Wizard defaults.** In the empty-state copy, which parts are ticked by default? Today everything except fee structures is ticked; I would keep that and make the fee box ask for the increase percentage.
10. **Roles.** The Principal and Accountant have the selector but no setup screens: confirm they only read, and that Teachers and others keep working on the current year.
11. **Departments, designations, employees, subjects, fee types, tax types, concessions (definitions), document types, grade scales, transport masters, inventory, notices:** confirm these stay school-level, as in the table.
