# SMSS — Project Guide for Claude Code

This is a multi-tenant School Management SaaS frontend (Angular), paired
with an existing, working .NET API (smss_api, separate repo/folder — not
rewritten, only consumed). Read this fully before making changes. This
file is the persistent memory for this project across sessions — keep it
updated as the app evolves; don't let it go stale.

## Stack & conventions
- Angular, standalone components only (no NgModules)
- Signals for component state (not plain class fields + manual change
  detection) — `signal()`, `computed()`, `toSignal()` for observables
- Reactive Forms for all forms
- SCSS, no inline styles
- `ChangeDetectionStrategy.OnPush` on every component
- Routes use `loadComponent` (lazy), and feature route files are mounted
  at the ROOT path in app.routes.ts — e.g. a schools feature's routes
  are `/schools`, `/schools/add`, NOT `/organization/schools/add`

## API contract — every backend endpoint returns this shape
    { "status": bool, "statusCode": int, "message": string, "data": T|null }
Model this as a generic `ApiResponse<T>` interface, used everywhere.

## Backend base URL
Configured via `environment.apiUrl`. Default dev: `https://localhost:7037`.

## Design system (match this exactly — see reference screenshot)
- Primary brand color: violet/purple (~#7C5CFC — refine against the
  actual logo gradient), used for: active sidebar item (solid pill with
  left accent bar), primary buttons, logo mark background
- Layout: fixed left sidebar (white/very light background) + top bar
  (white, border-bottom) + content area (light gray `#F8F9FB`-ish
  background) with white rounded cards floating on it
- Sidebar: logo + "SMSS" wordmark top-left, nav items with icons
  (lucide-style line icons), collapsible groups (e.g. "Masters" expands
  to Board Type / School Type / School Level / Status / Role), active
  item highlighted solid violet with white text
- Top bar: hamburger/menu toggle, current org switcher (avatar initial +
  name + code, e.g. "SMSS Admin / SUAD01"), search icon, notification
  bell (with unread dot), user menu (avatar + name + role, e.g.
  "SMSS Admin / Super Admin") with dropdown chevron
- Page header pattern used on every list/form page: small icon in a
  rounded square, bold page title, gray subtitle line, breadcrumb trail
  below (Home / Current Page), action buttons top-right (secondary
  outline + primary solid)
- Data tables: white card container, toolbar row with search input
  (icon-prefixed) + record count on the right, sortable column headers
  (up/down arrow icons), status shown as a pill badge (green bg/text for
  Active, matching pattern for Inactive), row actions as icon buttons
  (view/edit/delete) right-aligned, pagination footer (Showing X–Y of Z,
  items-per-page select, Previous/page-numbers/Next)
- Buttons: primary = solid violet rounded, secondary = white with gray
  border, danger = red, all with small icon + label
- Border radius: generous (8–12px) throughout — cards, buttons, inputs,
  badges all rounded, not sharp
- Typography: clean sans-serif, bold headings, muted gray for secondary
  text/subtitles/breadcrumbs

## Shared component library to build (shared/components/)
Build these as the foundation BEFORE any feature screens:
- `page-header` — icon, title, subtitle, breadcrumbs input, content
  projection for action buttons
- `card` — optional title, optional noPadding input, content projection
- `button` — variant: primary | secondary | danger | danger-ghost, size,
  disabled, type (button/submit), icon support via content projection
- `input` — label, type, required, placeholder, prefixIcon, help text,
  errorText, readonly/disabled support, ControlValueAccessor
- `select` — label, options: {label, value: string}[], required,
  multiple, errorText, ControlValueAccessor — IMPORTANT: value must be
  STRING typed (numeric ids get `.toString()`'d when building options)
- `table` — generic `TableColumn<T>[]` (key, label, sortable, width),
  rows input, loading state, sortKey/sortDirection, hasActions flag with
  an `#rowActions` template ref for custom action buttons per row,
  empty-state message
- `pagination` — currentPage, totalItems, pageSize, page/pageSize change
  events, "Showing X–Y of Z" text
- `icon` — wraps an icon set (lucide or similar), name + size inputs
- Toast/notification service (success/error/info/danger methods) and a
  confirm-dialog service (async confirm() returning boolean) — used
  throughout for feedback and destructive-action confirmation

## Layout structure
- `AuthLayoutComponent` — centered card, no sidebar, used for /login
- `MainLayoutComponent` — sidebar + topbar + router-outlet, used for
  everything else, guarded by an auth guard once real JWT auth exists
- `app.routes.ts` splits into an auth-layout branch (login) and a
  main-layout branch (everything else), each feature's routes file
  lazy-loaded via `loadChildren`

## Core services (core/services/)
- `ToastService`, `ConfirmDialogService` (used everywhere)
- `MasterDataService` — caches lookups (countries/states/districts/
  cities via cascading parent-keyed cache, plus board-types/
  school-types/school-levels/status/role via shareReplay(1)) and
  exposes both raw getters and `SelectOption[]`-mapping convenience
  methods for direct use in `<app-select>`

## Known backend state (DO NOT re-invent — this already works)
- School registration: POST /api/SchoolRegistration/register creates
  school + contacts + login user + role in one transaction. School code
  is immutable after creation. GET /schools, GET /schools/{id},
  PUT /schools/{id}. "Delete" = POST /schools/{id}/toggle-status
  (flips Active/Inactive, never a real delete). Status is NEVER sent by
  the client on create/update — server defaults new schools to Active.
- Logo: POST /schools/{id}/logo (multipart, field name "file"),
  POST /schools/{id}/logo/remove. Response `logoUrl` is a relative path
  like `/uploads/{schoolCode}/logo/....png` — prepend `environment.apiUrl`
  to render it.
- Master data: GET/POST/PUT + POST .../toggle-status under
  /api/MasterData/{board-types|school-types|school-levels|status|role},
  plus read-only cascading location endpoints (countries, states/
  {countryId}, districts/{countryId}/{stateId},
  cities/{countryId}/{stateId}/{districtId}).
- Auth: POST /api/Auth/login, /refresh, /logout, GET /me,
  POST /change-password. JWT bearer tokens. Login UI not yet built in
  the old project — build it fresh here.
- A Super Admin account already exists in the DB (bootstrapped via a
  one-time setup endpoint) — login screen should work against it once
  built: org_user_id SUAD01, standard username/password login.

## House rules
- No hardcoded status/role ids in any logic — those come from the API
- Don't build features not yet requested (no academic/attendance/exam
  modules yet — registration + master data + auth is the current scope)
- Ask before large architectural decisions; don't guess silently on
  anything that would be expensive to undo
## Current state (update as the app evolves)
- Done: design tokens (`src/styles/_tokens.scss`, CSS custom properties), shared component
  library (`shared/components`, import from the barrel `shared/components/index.ts`),
  Toast/ConfirmDialog services (hosts mounted once in `app.html`), AuthLayout + MainLayout
  (`layouts/`), nav in `layouts/main-layout/nav.config.ts`, routes with placeholder pages
  (`features/placeholder`), `environments/` (dev build swaps via fileReplacements),
  `ApiResponse<T>`, `ApiService` (prefixes apiUrl, unwraps envelope), `errorInterceptor`
  (toasts failures; opt out per request with `SKIP_ERROR_TOAST` HttpContext).
- Icons: curated Lucide subset in `shared/components/icon/icons.ts` (no npm dependency) — add
  new icons there.
- Nav URLs: `/dashboard`, `/schools`, `/masters/{board-type|school-type|school-level|status|role}`.
- Placeholders to replace: topbar org/user/notifications (hard-coded in `topbar.component.ts`),
  `/login` (`login-placeholder`), every `PlaceholderPageComponent` route, missing `/change-password`.
- Throwaway: `/dev/components-preview` (`src/app/dev/`) — delete once the look & feel is approved.
- School Registration feature built (`features/schools/`): list, add/edit/view (one `SchoolFormComponent`,
  `mode` + `schoolId` bound from route data/params), logo upload, status toggle, one-time credentials panel.
  Pure form logic lives in `utils/school-form.ts` (build form, map to/from API) and `utils/school-validators.ts`.
- School form rules: the school code is the school's UDISE+ code — exactly 11 digits, validated ONLY when adding
  (existing schools have legacy codes like SUAD01; on edit/view the control is disabled so it never blocks saving).
  A primary contact is mandatory: the add form starts with one pre-marked primary row, the last contact can't be
  removed, and at least one contact + exactly one primary is required on edit too. Every contact needs email AND mobile
  (alternate mobile/designation optional) — legacy saved contacts missing them must be completed before an update saves. The server itself only enforces
  `^[A-Za-z0-9_-]+$` for the code and 'exactly one primary IF contacts exist', so these two rules live in the UI only.
- `MasterDataService` rebuilt (`core/services/`) on `ApiService`; failed lookups are not cached.
- API facts learned: SchoolRegistration controller is `[Authorize]` (JWT needed — login not built yet);
  update never deletes contacts (so saved contacts can't be removed in the UI). The legacy
  subscription block (plan id / status / start / end on tb_schools) was REMOVED from the Register/Edit School form and from the
  request/response DTOs; subscriptions live only in tb_school_subscriptions. The old tb_schools columns still exist, unused.
- All School and Master Data API calls were verified live with curl (not clicked through in a browser yet).
  Test records left in the DB (inactive): school ZZ-TEST-001 (+ its login user), ZZTEST board type / school type /
  school level / role, and two "ZZ Test Status" rows.
- Dev server gotcha: a long-running `ng serve` can go stale and serve components WITHOUT their styles (inputs look
  unstyled). Restart it before blaming the CSS.
- Master Data (`features/masters/`): ONE generic `MasterListComponent` + `MasterFormModalComponent`, driven by a
  `MasterConfig` (see `models/master.model.ts`); each master is a config in `configs/` passed as route data
  (`data: { config }`, bound to the `config` input). All five are built (Board Type, School Type, School Level,
  Status, Role). Optional config hooks: `derive` (extra display fields), `deactivateWarning` (stronger confirm text),
  `formNotice`, `filter` (dropdown above the table, used by Status for its type) and per-field `minLength`. CRUD goes through `MasterCrudService`, which invalidates `MasterDataService` caches.
- Master API facts: every GET hides inactive rows unless `?includeInactive=true` (lists must pass it); update DTOs
  omit the code field (immutable); Status HAS POST/PUT/toggle and an `isActive` flag (not read-only); Role returns
  `isActive` + `isProtected` and the server only protects SUPER_ADMIN and SCHOOL_ADMIN; role deactivation with
  assigned users returns 409 with a message. Status names "Active"/"Inactive" are looked up BY NAME server-side —
  renaming them would break the app.
- Every `.subscribe()` on an HTTP call needs an `error` handler (interceptor already toasts) or RxJS rethrows it
  as an uncaught error.
- Auth built (`core/services/auth.service.ts`, `core/interceptors/auth.interceptor.ts`, `core/guards/auth.guard.ts`,
  `features/auth/`): login page, change-password page, bearer interceptor with single-flight refresh + retry,
  `authGuard` on the main layout, `guestGuard` on /login, real user/org in the top bar, logout. Login ID is the org
  user id (e.g. SUAD001); the response `user.username` is the person's DISPLAY NAME. Refresh tokens are single-use and
  rotated — replaying an old one revokes ALL of that user's sessions, so never refresh concurrently (AuthService.refresh
  is single-flight). Interceptor order matters: [errorInterceptor, authInterceptor] so a recovered 401 never toasts.
  Session lives in sessionStorage, or localStorage with "Keep me signed in". A first-login user (isFirstLogin) is sent to
  /change-password after login. Test sessions with `seedSession()` from `core/testing/auth-test-utils.ts`.
- ROLE ACCESS (UI): ONE config, `core/config/route-roles.ts` (`ROUTE_ROLES`), read by BOTH `roleGuard`
  (`core/guards/role.guard.ts`, a `canActivateChild` on the main layout so it re-runs on every page change) and the
  sidebar (`SidebarComponent.items`). Fails CLOSED: a route with no entry is denied. A new page needs an entry there —
  a test (`route-roles.spec.ts`) fails if a page has no entry or an entry has no page. `/dashboard` and
  `/change-password` are `'authenticated'` (denied users are redirected to /dashboard, so it must stay open).
  `AuthService.currentUserRoles` (signal) comes from the session restored synchronously from storage → no menu flash.
  This is UX only; the API is the real security boundary.
- ROLES: the API returns role NAMES ("Super Admin", "School Admin", …) in `user.roles` and the JWT role claim — NOT role
  codes — and names are editable in Master Data → Role. Renaming a role there changes access. The API's
  `[Authorize(Roles=…)]` must use the same strings (or the API should switch the claim to RoleCode).
- API SECURITY GAP (found 2026-10-09): the API has NO server-side role checks. A School Admin token can GET all schools,
  and POST/PUT master data (verified: POST /MasterData/board-types returned 201). Needs `[Authorize(Roles=…)]` re-enabled.
- School Setup (school-owned masters, `features/school-setup/`, sidebar group "School Setup", routes `/school-setup/*`,
  School Admin only in ROUTE_ROLES): Academic Year built (list + add/edit modal; status and "current" are row ACTIONS —
  toggle-status, Set as Current — never form fields). API `/api/AcademicYear` is always scoped to the token's school_id
  (shared helper `User.GetSchoolId()` in smss_api/Helpers, also used by School Profile `/me`); another school's id returns 404.
  Rules: first year auto-current; current year can't be deactivated; inactive year can't be set current; duplicate name 409.
  Super Admin's own account also has a school record, so it can reach these endpoints for ITS OWN (empty) school only.
- Class master built (`/school-setup/classes`, API `/api/Classes`, same tenant pattern as Academic Year): list defaults to
  Sequence Order ascending (ties by name); sequence_order is a smallint (1–32767, not unique); duplicate name per school 409;
  toggle-status has no refusal rules yet (Sections will reference class_id later).
- Section master built (`/school-setup/sections`, API `/api/Sections`): belongs to a Class. Unique (class_id, section_name), so the
  same name works under different classes. The DB does NOT tie class_id to school_id, so the service verifies the class belongs
  to the caller's school (400 otherwise). Responses carry joined className + classSequenceOrder; the list's Class column sorts in
  class display order. The form's class dropdown lists active classes only (plus the section's own class when editing).
- Four simple school-owned masters built (Subject, Employee Designation, Employee Department; Admission Type moved to a global Super Admin master at /masters/admission-type; routes
  `/school-setup/{subjects|employee-designations|employee-departments}`, API
  `/api/{Subjects|EmployeeDesignations|EmployeeDepartments}` (`GET /api/AdmissionTypes` is the read-only active-types list for school roles); Student Category was originally a fifth but was
  reclassified as GLOBAL and removed from here — see below). Backend: four independent
  entity/repo/service/controller sets in the Class style (generated from one template, no shared base, so per-master rules can
  be added freely). Frontend: ONE config-driven pair in `features/school-setup/` (`SchoolLookupListComponent` +
  `SchoolLookupFormModalComponent`, configs in `configs/school-lookups.config.ts`) — deliberately separate from the Super Admin
  `MasterConfig` pattern. Only Subject has a code field. Add a new simple school-owned master = a config + a route + a nav/ROUTE_ROLES entry.
- Class-Subject Mapping built (`/school-setup/class-subjects`, API `/api/ClassSubjects`): a checklist UI (class dropdown + subject
  checkboxes + Save), NOT a list/form. Save calls `POST /ClassSubjects/bulk {classId, subjectIds}` which replaces the class's
  whole set in one transaction (hard add/delete; status_id is only set to Active on insert, never toggled). There is no separate
  Class-Section mapping table: tb_sections.class_id is that relationship. The service verifies class AND subjects belong to the
  caller's school (DB doesn't). Mapped-but-inactive subjects stay visible in the checklist so a save never silently drops them.
- Global lookups added under Super Admin Masters: Religion/Caste Category, Blood Group, Gender (`/masters/{religion-category|
  blood-group|gender}`, API `/api/MasterData/{religion-categories|blood-groups|genders}`; Document Type was later moved to school-owned), written in the exact
  Board Type style (code immutable after create, duplicate code OR name -> 409, isActive toggle) inside MasterDataController/Service/
  Repository, and four more `MasterConfig`s for the same generic list. Columns use `is_active` (Board Type's is `isactive`); description is
  varchar(250); blood group names are max 10 chars. Gender (3) and Blood Group (8) come pre-seeded. Super Admin only in ROUTE_ROLES.
- Student Category is a GLOBAL lookup (Super Admin Masters, `/masters/student-category`, API `/api/MasterData/student-categories`, table
  `lut_student_category`, same style/config pattern as Gender & co.). The earlier school-owned version (tb_student_categories,
  /school-setup/student-categories, /api/StudentCategories) was deleted entirely.
- Document Types is SCHOOL-owned (`tb_document_types`; `/school-setup/document-types`, API `/api/DocumentType/{schoolId}[/update|/{id}/toggle-status]`).
  Fields: name (50), code (20, stored upper-case, unique per school), appliesTo STUDENT|EMPLOYEE|BOTH, isRequired; status via toggle. The routes carry
  {schoolId} (frontend takes it from the session via AuthService), but the controller REFUSES (403) any id that is not the JWT school_id and always
  uses the token value. TODO: drop {schoolId} from the routes. The global lut_document_type version was removed (the table itself still exists, unused).
  The shared table got a `type: 'badge'` column kind (pill, highlighted when the value is "Yes").
- Admissions (status-driven workflow, `features/admissions/`, routes `/admissions`, `/admissions/new`, `/admissions/:admissionId`, School Admin only;
  API `/api/Admission/{schoolId}[/submit|/{id}|/{id}/start-review|approve|reject|cancel|confirm]`). Statuses (lut_status stype ADMISSION_STATUS):
  APPLICATION_SUBMITTED -> UNDER_REVIEW -> APPROVED -> ADMITTED, with REJECTED (from review, reason required) and CANCELLED (from submitted/review).
  The valid actions per status live in ONE place on the client (`ACTIONS_BY_STATUS`) and mirror the server's state machine. `AdmissionActionsComponent`
  renders the buttons + dialogs for both the list rows and the detail page. Confirm Admission creates student + enrollment + guardian + link in ONE
  transaction; `classSectionId` is tb_sections.section_id (the dialog offers active sections of the applied class). Like Document Type, the routes
  carry {schoolId} but the controller refuses (403) anything but the JWT school_id; reviewer/approver ids come from the JWT (NameIdentifier), never the client.
  Aadhaar is masked server-side and never unmasked in the UI. No Student module/route exists yet: the detail page shows "Student ID: n" as plain text.
  The shared table's `type: 'badge'` column accepts a `tone(value)` function (gray|blue|green|red|violet|gray-strike).
- Existing Student Onboarding (`features/student-onboarding/`, route `/students/onboard-existing`, nav "Add Existing Student", School Admin only; API
  `POST /api/StudentOnboarding/{schoolId}/existing-student`). Direct entry into tb_students + tb_student_enrollments + tb_guardians (+ link), NO tb_admissions
  row and no review stage. The student's admission type is the global Admission Type NAMED "Existing Student" (lut_admission_type; managed by the Super Admin; found by name)  (was: tb_admission_types had no code
  column, so it is found by name, case-insensitive; never auto-created — the page shows a "contact support" banner when it is
  missing or inactive). Admission number: the school's own if supplied, else ADMNO{admission year}{4-digit seq} per school (same running number as
  Confirm Admission). Admission/enrollment dates are the historical admission date, not today. Needs Docs/smss-students-aadhar-number.sql
  (tb_students.aadhar_number + a per-school partial unique index) — the TbStudent entity maps that column, so RUN THE MIGRATION BEFORE DEPLOYING the API
  build, or every tb_students query/insert (including Confirm Admission) fails.
- Students (`features/students/`, routes `/students` and `/students/:studentId`, nav "Students", School Admin only; read-only — NO edit affordance until a
  student-update backend exists; API `GET /api/Student/{schoolId}?academicYearId=&classSectionId=` and `GET /api/Student/{schoolId}/{studentId}`).
  There is NO separate Class-Section mapping table/service: a section belongs to one class (tb_sections.class_id), and an enrollment's `class_section_id`
  is a tb_sections.section_id. So the list's Section dropdown = active sections of the chosen class (sections are NOT academic-year scoped). The list needs
  Year + Class + Section before it queries. Aadhaar is masked server-side. The profile's "current enrollment" = the enrollment in the school's current
  academic year, else an Active one, else the most recent year (then highest enrollment id) — see StudentService. `students.routes` must be mounted AFTER
  `student-onboarding.routes` in app.routes.ts (so /students/onboard-existing isn't read as a :studentId); a spec guards that.
- Student photos: `POST /api/Student/{schoolId}/{studentId}/photo` (multipart "file") and `.../photo/remove`; `profilePhotoUrl` on the list + profile DTOs
  (relative `/uploads/{schoolCode}/students/{studentId}/photo_<ts>.<ext>`; use `toUploadUrl()` from core/utils). Same rules and storage as the school logo:
  ONE validator `ImageUploadValidator` (helper/UploadRules.cs: 2 MB, PNG/JPG/WEBP, magic-byte check) shared by logo + photo, and the same
  IFileStorageService (`SaveStudentPhotoAsync`). The frontend reuses `LogoUploadComponent` (inputs noun='photo', icon='user'); the student is created
  first, then the photo is uploaded as a best-effort follow-up (a failure only warns). Table has a `type: 'avatar'` column kind.
- school_id generation (backend, `SchoolIdHelper` + `RegisterSchoolAsync`): `{PREFIX}{yyMMdd}{seq:D3}`, e.g. FIRS261013001. PREFIX = first 4 of A-Z/0-9 from the
  short name (else the school name; "SCHL" if neither leaves anything), yyMMdd = the UTC date, seq = schools created that UTC day + 1 (counted with an explicit
  UTC range, NOT `created_at::date`, because the DB session time zone is Asia/Calcutta). The id is also the login username. Legacy ids (sch2026xxx,
  SUAD0000001) are untouched. Two registrations in the same moment compute the same seq: the loser gets 409 "Registration ID collision — please submit again."
  and nothing is saved. Frontend assumes no id format.
- LOGIN ID vs DISPLAY NAME (2026-10-13): `tb_users.org_user_id` is the ONLY login credential (login request field `loginId`);
  `tb_users.display_name` (was `username`) is a non-unique label. The login/me `user` has `displayName` + `orgUserId` (no
  `username`). Needs `Docs/smss-users-login-id-and-school-short-code.sql` run BEFORE the API build is started.
  School admin login id = the school id (e.g. DPS261013001); `tb_schools.school_short_code` (DPS001, immutable, counted per
  prefix) is the base for student ids. STUDENT ID (2026-10-13): `tb_students.student_id` is the varchar business id
  `{short code}ST{nnn}` (DPS001ST001), generated ONCE by the app when the student record is created (confirm admission /
  existing-student onboarding: count of the school's students + 1; retried on a primary-key collision), and reused as the
  login's `org_user_id` — `POST /api/Student/{schoolId}/{studentId}/create-login` does no id generation; temp password =
  first 4 letters of the first name (A-Z, padded with X) + DOB `ddMM`, `is_first_login = true`. studentId is a STRING
  everywhere in the web app (never `Number()` a route param). Schools without a short code (registered before it existed)
  get "no short code configured" when admitting / onboarding. Emails (submitted / approved / id assigned / credentials)
  all go through `INotificationService`: own email, else guardian's, else skipped. Needs `Docs/smss-student-id-varchar.sql`. A
  `isFirstLogin` user is held on `/change-password` by `roleGuard` (it re-runs on every child navigation). The API does NOT yet
  reject a first-login token on other endpoints — UI only.
- IMPORT MASTERS (2026-10-13): `/school-setup/import-masters` (first item of School Setup, School Admin only; also where a new
  School Admin lands after replacing the temporary password). `GET /api/MasterImport/catalog` returns the ready-made choices
  (classes Nursery..Class 12, subjects, designations, departments, admission types incl. "Existing Student", document types)
  flagged `alreadyAdded`; `POST /api/MasterImport/import` with the picked keys per group creates only what is missing, in one
  transaction, always for the token's school. Each imported class gets Section "A" (an existing class that already has
  sections is left alone). Matching is case-insensitive; unknown keys -> 400. The catalog lives in
  `smss-api-service-layer/helper/MasterImportCatalog.cs` — add new choices there.
- FEE SETUP (2026-10-14, Docs/roles-workflow.md section 27; needs `Docs/smss-fee-setup.sql`): backend is complete for Fee Types, Fee Structures and
  Fee Concessions (`/api/FeeType`, `/api/FeeStructure`, `/api/FeeConcession`; all scoped to the token's school, POST toggle-status, 404 for another
  school's row). `isactive` is a BOOLEAN on these tables (not lut_status); responses also carry `statusName` so the generic school lookup list works
  unchanged. `GET /api/FeeStructure/{id}` returns the header plus its lines (fee type + frequency names joined); `GET /api/FeeStructure/frequencies`
  is the global lut_fee_frequency list. Structure = one per school + academic year + class (year/class are fixed after create); PUT replaces the
  lines (matched on fee type). Frontend so far: ONLY Fee Types, `/fee-setup/fee-types`, sidebar group "Fee Setup", via `FEE_TYPE_CONFIG` in
  `school-lookups.config.ts` (config got `codeRequired`, `codeMaxLength`, `group`). Fee Structures screens built (`features/fee-setup/`): list `/fee-setup/fee-structures`, builder `/fee-setup/fee-structures/new` and `/:feeStructureId/edit` (one dedicated
  FormArray page: year + class + name, then fee head rows; fee types already used in another row are disabled via `SelectOption.disabled`; totals are per
  frequency; year/class are locked when editing). Fee Concessions built (`/fee-setup/fee-concessions`, dedicated list + form modal in the class-list style because it has type/value/applies-to fields the generic
  name/code/description modal can't hold; `formatConcessionValue` gives "15%" / "₹2,000"). Unique (school_id, concession_code); value rules: PERCENTAGE 0<v<=100, FIXED v>0.
  Student Fee Assignment is a later module (needs the Student module).
- STUDENT FEE ASSIGNMENT (2026-10-14; needs `Docs/smss-student-fee-assignment.sql`): a student's class and academic year are NOT on tb_students — they live on
  tb_student_enrollments (academic_year_id + class_section_id -> tb_sections.class_id). `tb_student_fee_structure` (one per student per academic year) and
  `tb_student_fee_concessions` (unique student + concession). Confirm Admission and Existing-Student onboarding auto-assign the ACTIVE structure for
  school + class + year inside the same save; no match never blocks — the response carries `warnings` (shown as toasts) and `feeStructureName`.
  API (token school, no school id in the route): `GET /api/StudentFee/{studentId}`, `PUT .../structure`, `POST .../concessions`, `DELETE .../concessions/{concessionId}`;
  GET returns lines + concessions + net payable per frequency + `availableStructures` / `availableConcessions` in one response. Discount rules (StudentFeeService.Discounts):
  PERCENTAGE = % of each line it applies to; FIXED on a fee head = off that line; FIXED on the whole structure is spread over the lines in proportion to their
  amounts; stacked, capped at each line. Student profile has Profile | Fees tabs (`features/students/components/student-fees-tab`). Fee Collection / receipts are a later module.
  The automatic assignment runs AFTER the student is saved (`FeeAutoAssignment`): if it cannot be written the student stays and a warning is returned. Every request
  is wrapped by `GlobalExceptionMiddleware` (ApiResponse 500, full error in the log). RUN THE SQL FILES BEFORE DEPLOYING A BUILD THAT MAPS NEW TABLES.
- STUDENT FEE BILLING, STAGE 2 (2026-10-16, Docs/roles-workflow.md section 28; needs `Docs/smss-student-fee-items.sql`, after the assignment SQL): `tb_fee_structure_details.due_day`
  (required for Monthly/Quarterly/Half-Yearly lines, null otherwise), `tb_student_fee_items` (per student per year per fee head: the frequency THIS student pays at,
  is_applicable, base/concession/net PER PERIOD of the structure line) and `tb_student_fee_dues` (generated installments; `amount_paid` is written only by payments, a later
  stage). student_id is varchar(20) (section 28 says bigint). `StudentFeeBillingService.SyncAsync` is the one place that materialises items + dues; it runs after admission,
  assign/re-assign, concession add/remove, item edit and structure edit, and GET fee-items/fee-dues heal a student that has a structure but no items. Rules: year total of an item =
  net x periods of the STRUCTURE frequency, split over the student's frequency (Monthly 12, Quarterly 4, Half-Yearly 2, Annual/One Time 1; dates start in the academic year's start month,
  day = due day cut to the month length); One Time/Annual fees stay single charges, recurring ones can be paid Monthly/Quarterly/Half-Yearly/Annual (`FeeSchedule`). Regeneration keeps any
  installment with a payment or already past its date and re-spreads the rest over the unpaid future slots (slots = months, so a due-day change never makes a second installment).
  Status (Paid / Partially Paid / Pending / Overdue) is COMPUTED, never stored: Overdue = something owed and date passed (beats Partially Paid), due today is Pending; "today" is IST (`SchoolClock`).
  API: `GET /api/StudentFee/preview?academicYearId=&classId=` (admission form), `GET .../{studentId}/fee-items`, `PUT .../fee-items/{itemId}` {frequencyId?, isApplicable?}, `GET .../fee-dues`;
  Confirm Admission / existing-student requests take optional `feeItems: [{feeTypeId, frequencyId?, isApplicable?}]`. UI: `FeeConfigurationComponent` (existing-student form + confirm dialog),
  Fees tab shows items (edit frequency/applicability) and the due schedule with status pills (table tone `yellow` added). NO is_optional flag exists on tb_fee_types: the
  admission-time include/exclude checkbox is intentionally NOT built (waiting on a decision); applicability is editable per item from the Fees tab.
  UPDATE 2026-10-16 (needs `Docs/smss-fee-types-optional.sql`): `tb_fee_types.is_optional` (default false; "This fee is optional" checkbox on the Fee Types form + an Optional column). Only OPTIONAL
  heads get an include/exclude checkbox on the admission forms and are opt-in (unticked by default; also when `feeItems` is omitted); NON-optional heads always apply, the server ignores an
  attempt to switch one off at admission and `PUT fee-items` returns 400 for it. Mid-year admissions: installments are generated only from the student's start month (their
  enrollment date for that academic year, else the year start) for Monthly / Quarterly / Half-Yearly - same amount per installment, fewer of them; a single charge (One Time / Annual) is still
  billed in full but dated from the start date, never earlier. Schedules created before this rule are left alone (Sync does not count pre-start installments against what is owed).
  The preview endpoint takes `startDate` and reports `remainingInstallments` per frequency.
- STUDENT FEE BILLING, STAGE 3 - PAYMENT COLLECTION (2026-10-16; needs `Docs/smss-fee-payments.sql`): `tb_fee_payments` + `tb_fee_payment_allocations`; the ONLY thing that moves `tb_student_fee_dues.amount_paid`.
  API `/api/FeePayment`: `POST students/{studentId}` {amount, paymentMode, allocations?: [{feeDueId, amount}], remarks} (explicit split, or none = oldest installment first), `GET students/{studentId}` (history, newest first),
  `GET {paymentId}/receipt`. Rules: modes Cash/Cheque/UPI/Card/Bank Transfer/Online; allocations must add up to the amount exactly; every due must be this student's and this school's; an allocation above an installment's
  outstanding is refused (no overpayment, no silent loss); auto mode refuses an amount above the total outstanding. ONE transaction: installments are locked `FOR UPDATE` (two simultaneous payments can't both pay the same
  installment), payment + allocations + amount_paid are one SaveChanges. Receipt number `RCP-{yyyy}-{nnnn}`: per school per (IST) calendar year, max+1 under the unique (school_id, receipt_number) index with a 3-try
  retry. Collector comes from the token. NO void/reverse yet - waiting on a decision (see the report; `DELETE` is deliberately not mapped). Mid-year floor is now "first due date ON OR AFTER the admission date" (a student
  admitted 15 Oct with due day 1 first owes 1 Nov); a Quarterly/Half-Yearly fee whose remaining slots are all before the admission date leaves NO installment for that fee (flagged, not changed).
  UI: Fees tab -> "Collect Payment" (`CollectPaymentDialogComponent`: typing an amount splits it oldest-first, edits override, submit only when the split equals the amount, money compared in paise) -> receipt
  (`FeeReceiptDialogComponent`, Print / Save as PDF via a standalone escaped page in `utils/receipt-print.ts`), and a Payment history card with "Receipt".

## Stage 3 closing — void payment + due-date gap fix
- Payments are SOFT-voided (`POST /api/FeePayment/{id}/void`, body `{voidReason}`): row + allocations kept, `status='Voided'`, voided_by/at/reason set, allocated amounts subtracted from `tb_student_fee_dues.amount_paid` in one transaction. Receipt numbers are never reused. Only School Admin / Accountant (`User.CanManageFees()` on the API, `FEE_MANAGER_ROLES` in `fee-payment.model.ts`); already-voided or other-school payment → 404.
- Installment status is computed live, so a voided Paid installment reads Overdue/Pending again with no extra work.
- Voided receipts still open/print, with a VOID banner + watermark (`receipt-print.ts`, `fee-receipt-dialog`).
- `FeeSchedule.OwedSchedule`: if no configured due date is left on/after the start date, ONE installment dated at the start date for the normal per-period amount (no proration).

## Stage 4 — fee status on the student list + per-item payments
- `GET /api/Student/{schoolId}?academicYearId&classSectionId` now returns `feeStatus` (Overdue | Partially Paid | Pending | Paid | Not Set) + `feeTotalDue/Paid/Outstanding` per student, from ONE grouped query (`StudentRepository.GetFeeAggregatesAsync`) over the whole list. Rule lives in `FeeSchedule.Overall` (Not Set = no installments for that year).
- List badge reuses `dueStatusTone` (Overdue red, Partially Paid blue, Pending yellow, Paid green, Not Set grey) so it matches the Fees tab.
- Fees tab fee-items table has Paid / Outstanding columns; payments and voids reload the items.
- Receipt numbers: `FeePaymentRepository.LockReceiptNumbersAsync` (pg advisory xact lock per school) serializes number allocation; the unique-violation retry stays as a backstop.
- Fee status (closeout): `FeeSchedule.Overall(hasItems, ...)`: Not Set ONLY when no fee items exist for the year; items with nothing owed (optional heads off, full concession) = Paid. List endpoint takes optional `feeStatus` (All/blank = none; unknown = 400), filtered server-side; the list's Fee status dropdown reloads from the server and rides along in the Back-to-Students query params.

## Stage 5 — Fee dashboard + class report (read-only)
- API: `GET /api/FeeDashboard?academicYearId&classId&sectionId&days=7` and `GET /api/FeeReports/class/{classId}?academicYearId&sectionId`. Access = `User.CanViewFees()` (School Admin, Accountant, Principal); responses carry `canManage` (= `CanManageFees()`), false for the Principal, whose UI hides drill-down + CSV export. First view-vs-manage split in the project: just these two helpers in ClaimsPrincipalExtensions.
- Dashboard = 4 SQL statements (year, class check, one aggregate over dues, one monthly sum over Active allocations); class report reuses `IStudentRepository.GetFeeAggregatesAsync` (same rule as the student list).
- Collected = money on Active payments' allocations to in-scope installments (equals sum of amount_paid; voided excluded). Month trend = by payment date, IST.
- No student-wise report endpoint: the student's Fees tab (fee-items + fee-dues + payments) IS the statement.
- Frontend: `features/fee-reports` (/fee-dashboard, /fee-reports/class), nav group "Fees"; month trend is a plain table with CSS bars (no chart lib); CSV export is a Blob, no library.

## Accountant access to the student record
- `/students/:studentId` is open to School Admin + Accountant. For an Accountant the page shows the student summary header and the Fees tab ONLY (Profile tab with photo / student-login actions is School Admin only); "Back" goes to the class report. Inside the Fees tab, structure assign / concessions / per-item edit are School Admin only (UI-only: the API has no role checks on those endpoints yet); collect + void are available to both.
- The Accountant reaches a student via Fee Reports → Class-wise Report → "Fees". `/students` (the list) stays School Admin only.

## Server-side role checks on fee endpoints (closes the UI-only gap)
- `User.CanConfigureFees()` = School Admin only: all writes of FeeType / FeeStructure / FeeConcession and the billing writes in StudentFee (fee-item change, assign structure, apply / remove concession) return 403 otherwise. Reads stay open to any signed-in user of the school. `CanManageFees()` (School Admin + Accountant) is only for collecting / voiding payments. Decision: the Accountant does NOT configure fees (matches the frontend route rules, where all of Fee Setup is School Admin only).
- `GET /api/Student/{schoolId}/{studentId}` returns a LIMITED profile (`limited: true`: header, class/section, status only) to an Accountant who is not also a School Admin; every other role gets the full profile as before. Photo upload/remove and create-login return 403 for that Accountant. Helpers: `ClaimsPrincipalExtensions.IsAccountantOnly()`, `ControllerForbidden.Forbidden()`.
- Still open (not fee endpoints): admissions / other modules have no role checks.

## Employee module (Docs/smss-employees.sql — applied to the real smss-db on 2026-10-22)
- ONE table, tb_employees, for all staff; employee_id = `{school short code}EM{nnn}` (e.g. DPS001EM001, max-suffix+1 under a per-school advisory lock), reused as the login id. What an employee may DO comes only from the roles on their login (tb_user_roles); designation is just a title.
- "Hide this row" = `status_id` (lut_status Active/Inactive, like tb_students / the masters), INDEPENDENT of `employment_status_id` (lut_employment_status: Active, On Leave, Resigned, Terminated, Retired). A login works only while BOTH switches say enabled: row Active (`status_id`) AND employment status not blocking (`lut_employment_status.blocks_login`: Resigned / Terminated / Retired block; On Leave and Active don't). `EmployeeService.SyncLoginAsync` recomputes the login's tb_users status from both on every employee update and toggle, so reverting one switch never re-enables a login the other holds off. Creating a login for a blocked employment status returns 409.
- gender_id / blood_group_id are bigint FKs to lut_gender / lut_blood_group (tb_students uses plain int, no FK).
- Photos: `{schoolCode}/employees/{employeeId}/photo_<ts>.<ext>` under the PUBLIC /uploads (same rules as student photos). Documents: PRIVATE store (`FileStorage:PrivateRootPath`, default `uploads-private`, never served by URL), random file names, downloaded only via `GET /api/Employee/{id}/documents/{docId}/download` (School Admin). Removing a document = status Inactive (kept).
- Create login: `POST /api/Employee/{id}/create-login` body `{roleIds}`; roles come from lut_roles filtered to an ALLOW-LIST by role_code (`RoleCodes.AssignableToEmployees`: SCHOOL_ADMIN, PRINCIPAL, TEACHER, ACCOUNTANT; add e.g. LIBRARIAN there later; SUPER_ADMIN, STUDENT, GUARDIAN are never assignable even if listed); random 12-char temp password shown once + emailed; user_type "Employee"; 409 if a login exists.
- All Employee endpoints (reads too) are School Admin only via `User.IsSchoolAdmin()`; frontend `/employees*` routes are School Admin only. The list is paged and filtered on the SERVER (unlike the older lists).
- Deliberately NOT built: teacher-subject mapping, class-teacher assignment.

## Class-Teacher Assignment (Docs/smss-class-teacher-assignments.sql — applied to the real smss-db on 2026-10-22)
- `tb_class_teacher_assignments` (assignment_id, school_id, academic_year_id, class_id, section_id, employee_id, status_id, assigned_by, audit). Sections are their own table and are NOT year-scoped, so the year lives on the assignment. class_id is kept consistent with the section by a composite FK to tb_sections(section_id, class_id) (the migration adds UNIQUE (section_id, class_id) there).
- ONE Active row per (school, year, class, section) is enforced by a partial unique index; its `WHERE status_id = <Active sid>` literal is resolved from lut_status when the migration runs. Reassign = deactivate old row + insert new, in one transaction under a per-section advisory lock; nothing is deleted (history via GET /api/ClassTeacher/history).
- Eligible teacher = Active employee record + employee_type Teaching + employment status not blocking login + Active login holding an Active role with role_code TEACHER (`RoleCodes.Teacher`).
- Endpoints (`api/ClassTeacher`, School Admin only except `check`): POST assign, POST unassign, GET current, GET (list of every active section with its teacher or none), GET history, GET eligible-teachers, GET check (employeeId, sectionId, academicYearId? = current year): "is X the active class teacher of Y right now" for Attendance; a School Admin may ask about anyone, a teacher only about themselves. In-process callers use `IClassTeacherService.IsClassTeacherAsync`. The check also needs the person to still be an eligible teacher (a Terminated class teacher answers false though the row stays).
- UI: School Setup -> Section list: academic-year picker + a "Class Teacher" dropdown per active section (generic `type: 'template'` table cell with `#cell`), "Missing" flag per section and a banner for sections without one.
- Login sanity check (2026-10-22): Teacher (Employee) and Student logins both work end to end (first-login password change, /Auth/me, no admin endpoints); both land on the Dashboard, which is still the "coming soon" placeholder for every role, with only Dashboard in the menu.

## Attendance (Docs/smss-attendance.sql — applied to the real smss-db on 2026-10-22)
- Roster source (no new model): `tb_student_enrollments` (student_id, academic_year_id, class_section_id = tb_sections.section_id, status_id, roll_number; UNIQUE (student_id, academic_year_id), so one section per student per year; class_section_id has no FK). Active roster of a section for a year = Active enrollment of an Active student (`AttendanceRepository.GetRosterAsync`). The academic year of a date = the year whose start/end contain it.
- `lut_attendance_status` (PRESENT, ABSENT; Late/Half-Day later are rows, and the UI/summary already work off the lookup) + `tb_student_attendance` (class_id denormalised, composite FK to tb_sections, UNIQUE (student_id, attendance_date), corrected_by/at/reason all-or-none with a non-blank reason by CHECK).
- `POST api/Attendance/submit`: whole section, date MUST be the server's IST today, caller = the section's class teacher (asked of `IClassTeacherService.IsClassTeacherAsync`, so a Terminated teacher fails) or a School Admin; must cover EVERY active student (400 names the missing / unknown / duplicate ids; nothing written); resubmitting today overwrites; per-section-day advisory lock + the unique constraint as backstop; 409 if a student is already marked today in another section or if an admin has corrected today's marks (use the correction route).
- `PUT api/Attendance/correct` (School Admin): one student + date (any day up to today, no time limit) + status + required non-blank reason (<=500). If the day has a mark it is CHANGED; if it has NONE it is ADDED (a correction with nothing to overwrite: `created: true`, `previousStatusName: null`, marked_by = corrected_by = the admin, same corrected_* audit fields). An add needs an academic year covering the date, an enrollment that year, and a date on/after the enrollment date; section/class/year come from that enrollment. Only the latest correction's reason/time/admin is kept on a row. Adding or correcting TODAY's marks blocks the teacher's resubmission of that section (409): the admin then completes the day via further adds.
- Reads: `GET section/{id}?date=` (class teacher of that section or School Admin; roster + marks; shows students who left but have a mark that day), `GET student/{id}?from&to` (admin, or the class teacher of the student's section; <=366 days; per-status summary + present %), `GET missing?date&academicYearId` (admin; active sections with students and no marks), `GET my-sections` (the sections the caller can mark today).
- UI: `/attendance/mark` (Teacher + School Admin), nav "Mark Attendance": everyone defaults to Present, one tap cycles the status, one Submit; shows saved marks if today is already marked. NOT built: admin correction / "who hasn't marked" screens, Student/Guardian screens, past-day browsing in the UI (the endpoints exist).

## Forced first-login password change is enforced SERVER-SIDE
- `FirstLoginEnforcementMiddleware` (after authentication/authorization): for any request that needs a signed-in user, it reads `tb_users.is_first_login` fresh from the database (one PK lookup; not a token claim, so it can never be stale or forged). While true, everything except `POST /api/Auth/change-password`, `GET /api/Auth/me`, `POST /api/Auth/refresh`, `POST /api/Auth/logout` returns the standard 403 "Password change required. Change your temporary password to continue." Anonymous endpoints (login, refresh, logout, bootstrap), unknown paths and unauthenticated requests are not touched (401 stays 401). The Angular `roleGuard` still mirrors it for the screen.
- Applies to EVERY account on a temporary password, including a freshly registered School Admin. A token issued before the change is released as soon as the flag clears (its refresh token is revoked).
- Test scripts: the older API test scripts sign in with temporary passwords and use the tokens as normal sessions, so their `login()` helper now clears `is_first_login` in the throwaway test DB right after a successful login (the temporary password itself is unchanged). `fl_test.py` uses raw logins to test the block itself.

## Academic Calendar (Docs/smss-school-events.sql — applied to the real smss-db on 2026-10-23)
- `lut_event_category` (Holiday #22c55e, Exam #ef4444, PTM #f59e0b, Staff Meeting #3b82f6, School Event #8b5cf6, Other #6b7280; `color_hex` CHECKed as #rrggbb) + `tb_school_events` (one academic year, start_date..end_date, is_all_day with start/end time all-or-none by CHECK, single-day end time must be after start, `status_id` soft delete, created_by). The same rules are enforced in the service AND by CHECK constraints.
- `api/SchoolEvent`: POST / PUT / DELETE(soft) need `User.CanManageEvents()` (School Admin or Principal; a new helper, not IsSchoolAdmin). Reads (`GET ?from&to[&academicYearId]` = events overlapping the range, max 400 days; `GET upcoming?take=5` = next events from today, ones still running included and flagged `isOngoing`; `GET categories`) are open to any signed-in user of the school: no audience targeting. `academicYearId` on a write is optional: the server uses the year containing the start date and requires the whole event to fall inside it.
- UI: `/calendar` (all school roles, nav "Calendar" right after Dashboard): month grid (6 weeks, Sunday first, coloured chips, "+N more"), prev/next/Today, selected-day list, upcoming card, legend, details modal; School Admin / Principal also get Add / Edit / Delete (a category chip picker showing each colour). Week/day/list views not built.

## Teacher Timetable (Docs/smss-timetable.sql — READY, NOT yet run on the real smss-db)
- `tb_periods` (the school's bell schedule: period_number, start/end time; UNIQUE (school, number), CHECK end > start; NOT year-scoped) + `tb_timetable_entries` (one subject + teacher + room in one period of one weekday, for one section in one academic year; day_of_week CHECK 1..6, so Sunday/0/7 are refused by the database too; composite FK (section_id, class_id) -> tb_sections; subject -> existing `tb_subjects`; teacher -> `tb_employees`).
- TWO partial unique indexes on Active rows (their `WHERE status_id = <Active sid>` literal is resolved from lut_status when the file runs): one Active entry per (school, year, class, section, day, period), and one Active entry per (school, year, teacher, day, period) = a teacher cannot be in two places. Changing a slot = deactivate the old row (kept as history) + insert the new one in one transaction, serialised by a per-(school, year, day, period) advisory lock; unique violations are caught as a 409 backstop.
- Rules (service): day 1..6 only; subject must be Active AND mapped to the section's class in Class-Subject Mapping; teacher = Active record + employee_type Teaching + employment status that still works (a login is NOT required); a teacher already teaching elsewhere in that day+period+year -> 409 naming the class, section and subject; the same details again -> 200 no-op; rooms are free text and are NOT checked for double booking.
- Endpoints: `api/Period` (GET [?includeInactive=false], POST, PUT {id}, POST {id}/toggle-status; School Admin only; a period used by Active entries cannot be deactivated, active periods cannot overlap, a number is never reusable while the row exists). `api/Timetable`: POST assign, POST unassign (clear a slot), GET lookups?sectionId, GET class/{sectionId} (these four School Admin only); GET teacher/{employeeId} (School Admin any, a teacher only themselves, 403 otherwise) and GET my (the caller's own employee record). Grids have one row per ACTIVE period and a cell for each of Monday..Saturday; `academicYearId` defaults to the year containing today.
- UI (`features/timetable`): `/school-setup/periods` (School Admin, nav School Setup -> Periods), `/timetable` (School Admin, nav "Timetable": year + class + section pickers, click a cell -> modal to assign / change / clear), `/timetable/my` (Teacher, nav "My Timetable": read-only week). The shared `app-timetable-grid` renders both (selectable only on the admin page).
- NOT built: the Principal / class teacher / students / guardians reading a section's timetable, substitutions, clash checks for rooms.

## Leave Management (Docs/smss-leave.sql — READY, NOT yet run on the real smss-db)
- `lut_leave_type` (global; 8 seeded rows: employee Casual / Sick / Earned / Unpaid / Other, student Sick / Personal / Other. "Sick Leave" and "Other" appear twice ON PURPOSE, one per applicant kind, told apart by `type_code` EMP_* / STU_* and the applies_to flags) + `tb_employee_leave_requests` + `tb_student_leave_requests` (status varchar CHECK Pending / Approved / Rejected / Cancelled; approved_by / approved_at = who DECIDED, approve or reject). No quota / balance / accrual columns, by decision.
- DB: to_date >= from_date; a Rejected row needs a non-blank decision_reason; an exclusion constraint (needs the `btree_gist` extension, created by the migration) keeps one person's Approved leaves from overlapping. App: approving an overlap is 409 (Pending ones never conflict); only Pending can be decided / cancelled (else 409); reject needs a reason (400); per-person advisory lock serialises approve / reject / cancel.
- `api/EmployeeLeave` (apply self or School Admin on behalf; PUT {id}/decide needs `User.CanApproveLeave()` = School Admin or Principal, and nobody decides their own request; cancel = employee / whoever recorded it / School Admin; GET my; GET list) and `api/StudentLeave` (School Admin or the student's CURRENT class teacher via `IClassTeacherService.IsClassTeacherAsync` apply / decide / cancel; GET ?sectionId=&status= is self-only for a class teacher). `api/LeaveType?appliesTo=`.
- Leave writes nothing to attendance or class-teacher assignments.
- UI (`features/leave`): `/leave/my` "My Leave" (Teacher, Principal, Accountant, School Admin), `/leave/requests` "Leave Requests" (School Admin, Principal), `/leave/students` "Student Leave" (Teacher, School Admin). `LeaveApplyModal` serves all three apply cases; `LeaveRejectModal` forces a reason. The student picker reuses `GET Attendance/section/{id}` and the section picker `Attendance/my-sections`.
- NOT built: a student / guardian leave screen, leave shown as a hint on Mark Attendance, leave balances, leave on the calendar.

## Homework v1: publish + view (Docs/smss-homework.sql — READY, NOT yet run on the real smss-db)
- `tb_homework` (school, academic year, composite FK (section_id, class_id), subject, `employee_id` = the OWNING teacher, title, description <= 2000, assigned_date, due_date with CHECK due >= assigned, attachment_path = key in the PRIVATE store, status_id). Delete = status Inactive. No submissions, per-student status, review or marks; no Principal / Guardian access.
- Create: EVERYONE (School Admin included) must pass the Class-Subject Mapping rule - the subject needs an Active `tb_class_subjects` mapping to the section's class, else 400 (same rule the Timetable enforces). School Admin (any mapped subject of any section, names the owner teacher because the school-id login is not an employee) or a Teacher IF `ITimetableService.IsTeachingSectionSubjectAsync` (an Active timetable entry for that exact section + subject + academic year) is true, else 403 naming subject and section. Update / delete / attachment: ONLY the owner or a School Admin (another eligible teacher gets 403); section / subject / year / owner are fixed after creation. `User.CanManageHomework()` = School Admin or Teacher.
- Reads: `my` (what the caller owns), School Admin `GET ?...` and `section/{id}`, Student `student/my` (current section via the current academic year + Active enrollment of an Active student, all subjects, soonest due first), `{id}`. Date filters apply to the due date.
- Attachment: one per homework, `{schoolCode}/homework/{id}/attachment_<ts>.<ext>` in the private store, PDF / PNG / JPG / WEBP, 5 MB, signature checked (same validator as employee documents), served only by `GET attachment/{id}` with the same visibility as the row.
- UI (`features/homework`): `/homework` (Teacher, School Admin) and `/homework/my` (Student). A teacher's section / subject choices come from `Timetable/my`.
- Possible follow-ups: pagination of the lists, the original file name on download, Principal / Guardian read access, student submission.

## Admission pipeline (Docs/smss-admission-pipeline.sql — READY, NOT yet run on the real smss-db)
- Built by EXTENDING `tb_admissions` (already: application number, review / approve / reject / cancel / confirm-creates-student), not a parallel table. Status stays `status_id` -> lut_status ADMISSION_STATUS: Submitted = APPLICATION_SUBMITTED, Withdrawn = CANCELLED, converted = ADMITTED. New columns previous_school, review_notes, rejected_by, rejected_at; DB checks: REJECTED needs a non-blank reason, ADMITTED <=> student_id set, one application per student.
- New role ADMISSION_STAFF (allow-list in `RoleCodes`, name "Admission Staff"). `CanManageApplications()` = School Admin, Principal, Admission Staff (everything incl. documents and the student hand-off); `CanDecideAdmission()` = School Admin, Principal only (approve / reject; must be Under Review first). Every Admission endpoint is now role-checked (before: any logged-in user of the school).
- Conversion: Confirm Admission is the ONE way an Approved application becomes a student (it assigns the fee structure); it now needs `CanManageApplications()` and runs under a per-application advisory lock. The Create Student hand-off, `prefill` and `mark-converted` were retired before deployment. Known gap: Confirm does not copy the application's Aadhaar to the student.
- Student endpoint hardening: list / profile refuse Student and Guardian logins (403); photo upload / remove, create-login and `existing-student` are School Admin only; staff reads unchanged (Accountant limited view intact); no Teacher narrowing.
- Application documents: new `tb_admission_application_documents`, private store `{schoolCode}/admissions/{id}/documents/`, STUDENT / BOTH document types, frozen once Rejected / Withdrawn / Admitted.
- NOT built: Enquiry stage, auto-creating the student on approval, a second conversion screen, copying documents to the student, applicant self-service. Old `tb_admission_documents` is unused and untouched.

## Internal Assessments / Class Tests (Docs/smss-assessments.sql — READY, NOT yet run on the real smss-db)
- `lut_assessment_type` (Class Test / Unit Test / Monthly Test / Other), `tb_class_assessments` (header: composite FK (section_id, class_id), `employee_id` = the OWNING teacher, max_marks > 0, status_id soft delete) and `tb_student_assessment_marks` (a mark OR absent, CHECKed; unique per student per test; ON DELETE CASCADE). `obtained <= max` is a service rule only.
- Create: Teacher only for what the Timetable says they teach (`IsTeachingSectionSubjectAsync`); a School Admin bypasses that but BOTH must pass the Class-Subject Mapping rule (400 naming subject and class). `User.CanManageAssessments()` = School Admin or Teacher. Update / delete: owner or School Admin (another eligible teacher 403); section / subject / class / year / owner are fixed after creation.
- The marks must cover every active roster student exactly once (the Attendance roster rule) or 400 and nothing is written; update re-submits the whole roster under an advisory lock; a student who left keeps their stored result (`onRoster: false`). Test date can't be in the future; max <= 9999.99, two decimals.
- Reads: `my`, School Admin list and `section/{id}`, `{id}` (owner / School Admin), Student `student/my` (own marks only, most recent first, no averages). Extra endpoints: `types`, `roster` (a subject teacher cannot use Attendance's roster endpoint).
- UI (`features/assessments`): `/assessments` (Teacher, School Admin; roster form with an Absent toggle per student) and `/assessments/my` ("My Results", Student).
- NOT built: report cards, grading, averages / ranking, Principal / Guardian access.

## Notices / Communication (Docs/smss-notices.sql — READY, NOT yet run on the real smss-db)
- `tb_notices` (audience CHECK ALL / STAFF / STUDENTS_GUARDIANS, soft delete via status_id) and `tb_notice_reads` (UNIQUE (notice_id, user_id), ON DELETE CASCADE). Published immediately; no drafts or scheduling.
- Audience tiers come from `INoticeService.ResolveAudienceTiersAsync` (reuse it, do not re-derive): STAFF = school-id login or Active employee + Active role; STUDENTS_GUARDIANS = Active Student login or user type `Guardian` / role GUARDIAN; ALL = everyone Active.
- `User.CanManageNotices()` = School Admin or Principal. Edit / delete: School Admin or the creating Principal (other Principal 403). `GET {id}`: tier match or CanManageNotices, always upserts the read; cross-school / deleted = 404.
- UI (`features/notices`): `/notices` (School Admin, Principal), `/notices/my` (all school roles), topbar bell wired to `NoticeService.unreadCount` (refreshed on every navigation; skipped for users without a school). Day filters use the school (IST) day via `SchoolClock.StartOfDayUtc`.
- NOT built: scheduling / drafts, email, class targeting, sender-side read report.

## Student Dashboard (read-only; no new tables)
- `GET /api/StudentDashboard` (Student role only, 403 otherwise; student + school come from the token, no id in the route) composes the existing services in `StudentDashboardService`: profile, attendance (`IAttendanceService.GetOwnYearAsync`, Present/Absent only, year start..today), `ISchoolEventService.CountUpcomingInYearAsync` + `GetUpcomingAsync`, notices (`GetUnreadCountAsync` / `GetMyAsync`), today's classes, results (`IAssessmentService.GetStudentMyAsync`) and leave. Every part except the profile degrades to empty (and is logged) instead of failing the page.
- New student reads: `GET /api/Timetable/student/my` (the caller's current section grid; 404 when not enrolled this year) and `GET /api/StudentLeave/my?status=&from=&to=` (own requests, read-only; from/to keep requests whose dates overlap the range). Both Student role only.
- Today's class status (Completed / InProgress / Upcoming) is computed on read by `StudentDashboardService.TodayClasses` against the India clock (`SchoolClock.TimeNow()`): start inclusive, end exclusive; Sunday is empty. Never stored.
- UI: `/dashboard` is now `DashboardPageComponent`: a Student gets `StudentDashboardComponent`, every other role still the placeholder. Not built: Edit Profile, Grade/CGPA (no Examination module), Half-Day/Late (lut_attendance_status has only PRESENT/ABSENT), a calendar month widget (the month grid lives inside the Calendar page, so the dashboard lists upcoming events and links there).

## Teacher Dashboard (read-only; no new tables)
- `GET /api/TeacherDashboard` (Teacher role only via `User.IsTeacher()`, 403 for every other role incl. School Admin; no id in the route) composes existing services in `TeacherDashboardService`. The employee id is the caller's login id (`ITimetableRepository.GetUserLoginIdAsync`, the lookup `Timetable/my` uses); profile = `IEmployeeRepository.GetDetailAsync`; `subjectsTaught` = distinct subject names of the Active entries of `ITimetableService.GetMyGridAsync` (every section they teach, not just class-teacher ones); `classTeacherOf` = `IClassTeacherService.ListAsync(year)` filtered to the caller (year = the one containing today, taken from that grid).
- For the class-teacher sections only: `totalStudents` and `presentToday` / `absentToday` come from `IAttendanceService.GetSectionAsync` per section (roster + today's marks; Present / Absent counted among the CURRENT roster only; the Attendance service also re-checks the caller is that section's class teacher). All four numbers are `null` ("not applicable"), never 0, when `classTeacherOf` is empty.
- Attendance folding (`TeacherDashboardService.SummariseAttendance`): none of the sections marked -> `notMarkedYet: true`, present/absent null; all marked -> sums; mixed -> sums of the marked ones + `unmarkedSections` = how many are not marked yet.
- `feePending` = distinct students on the Active roster of those sections with at least one `tb_student_fee_dues` row with due_date in the current India calendar month (first day inclusive, first of next month exclusive) and `amount_paid < amount_due`. A head count only (no amounts, no names). It lives in `ITeacherDashboardRepository` (injected ONLY into `TeacherDashboardService`): Teacher was NOT added to `CanViewFees` / `CanManageFees` / `CanConfigureFees` and there is no Teacher-callable fee endpoint.
- Every part except the profile degrades instead of failing the page: it is logged and named in `partsUnavailable` (`classTeacherOf`, `subjectsTaught`, `totalStudents`, `feePending`, `attendance`); the UI shows "Unavailable" for those (never a wrong 0). No academic year covering today makes the year-dependent parts unavailable, not empty.
- UI: `DashboardPageComponent` now branches Student / Teacher / placeholder. `TeacherDashboardComponent` (`features/dashboard/pages/teacher-dashboard/`): profile (no Edit Profile), "Class Teacher Of" (or "You are not currently a class teacher."), "Subjects Taught" (or "No subjects assigned yet."), four stat cards via `buildTeacherStats` (`utils/teacher-dashboard-format.ts`): "Not applicable" / "Not marked yet today" / "Unavailable" are words, not 0. Not built: Notice Board, Calendar, Student Marks, Leave Status for teachers.
- KNOWN, pre-existing (not changed here): `GET /api/StudentFee/{id}`, `.../fee-dues` and `GET /api/FeePayment/students/{id}` answer 200 to a Teacher (reads on those controllers are open to any signed-in user of the school).

## School Admin Dashboard (read-only; no new tables)
- RETIRED in Stage 1c (24 Nov 2026): the older `GET /api/SchoolDashboard/summary`, its `SchoolDashboardComponent`, service and fixture were removed (nothing called them). The School Admin's /dashboard is `SchoolAdminDashboardComponent` (`GET /api/Dashboard/school-admin?academicYearId=`), shown by `DashboardPageComponent`. The description below is the OLD page, kept for history: its shared chart and date helpers now live in `utils/role-dashboard-charts.ts` and `utils/dashboard-dates.ts`, and the look shared with the Principal / Accountant / Admission pages in `pages/role-dashboard.scss`.
- (old) `GET /api/SchoolDashboard/summary` (School Admin only) -> `SchoolDashboardComponent`, shown by `DashboardPageComponent` after the Student / Super Admin / Teacher branches. Six cards link to /students, /employees, /attendance/mark, /fee-dashboard (x2), /admissions; attendance (line, null = gap) and fee (bar) charts reuse `app-chart`; alerts link to /leave/requests, /leave/students, /fee-dashboard (class-teacher alert has no screen). Pure builders live in `utils/school-dashboard-format.ts` and `school-dashboard-charts.ts`. A failed part reads "Unavailable", never 0. Full write-up: Docs/roles-workflow.md section 44.
- **Redesigned School Admin dashboard (Dec 2026, stages 1-5; no new tables).** Page = compact welcome banner, six key-figure cards (Total Students, Total Employees, Today's Attendance, Fee Collected, Fee Outstanding, Pending Admissions), Trends (attendance + fees), Alerts & Reminders, three lists (Upcoming Events, Recent Notices, Recent Admissions), a small "glance" row (new admissions, vehicles) and the Finance section. The Principal page is unchanged and still has its own Pending promotion tile; the School Admin page does not.
- Endpoints (all `DashboardController`, School Admin only, school from the token): `GET api/Dashboard/school-admin?academicYearId=` (key figures + finance), `/attendance-trend` (lock ATTENDANCE), `/fee-trend` (lock FEES), `/alerts` (each item gated on its own lock, not the whole call), `/recent-admissions?take=5` (lock STUDENTS; take 1-20, default 5, below 1 = 400). Lists also use the existing `GET api/SchoolEvent/upcoming?take=5` and `GET api/Notice?take=5` (new optional `take`, 1-100). A locked widget is simply not drawn; an error shows "could not be loaded" + Try again; empty shows a sentence; loading shows a skeleton of the same minimum height.
- Alert codes, in order: EMPLOYEE_LEAVE_PENDING, STUDENT_LEAVE_PENDING (lock LEAVE), SECTIONS_WITHOUT_CLASS_TEACHER (never locked), FEES_OVERDUE (FEES), ATTENDANCE_NOT_MARKED_TODAY (ATTENDANCE), PENDING_DOCUMENTS (STUDENTS), PROMOTION_PENDING (PROMOTION), PARENT_DETAILS_INCOMPLETE (STUDENTS; only returned when above 0). Severity = ATTENTION | OK | UNAVAILABLE (a failed item has no count). A locked item is omitted.
- Attendance cutoff: ATTENDANCE_NOT_MARKED_TODAY is only returned once `now >= cutoff`; cutoff = the start of the first period of the school's default Active schedule (`FirstPeriodStartAsync`), else 10:00 India time (`DefaultAttendanceCutoff`); a failed read falls back to 10:00.
- Day rule (`AttendanceDayRules.Classify`): a day is NOT a school day if it is a Sunday, an active HOLIDAY event, or outside the academic year. Trends skip those days; they are never counted as absent.
- Loading: every widget call starts at once (no waterfall): the widgets wait only for the app's viewing year (`YearContextService`), not for the dashboard call. A year change reloads the dashboard figures, both trends and alerts; the three lists have no year and never reload. Cold load = 8 dashboard calls (year list, dashboard, alerts, two trends, three lists), each once. Charts carry a sentence as their text alternative (`attendanceSummary`, `feeSummary`). Colours come from tokens only (text on tinted cards is `--color-text`; hue is carried by an icon/border as well).

## Role dashboards, password reset and login throttling (added 2026-11)
- `/dashboard` by role (`DashboardPageComponent`; the first role an account holds in this order wins: Student, Super Admin, Teacher, School Admin, Principal, Accountant, Admission Staff; Guardian still sees the placeholder). One aggregate endpoint each, composing existing services, each part guarded: a failed part is named in `partsUnavailable` and shown as "Unavailable", never 0; each empty category has an empty state. `GET /api/PrincipalDashboard/summary`, `/api/AccountantDashboard/summary`, `/api/AdmissionDashboard/summary`: only that role (403 otherwise, 401 anonymous), school from the token, no new tables. The three components reuse the School dashboard stylesheet; shared card/alert helpers are in `utils/role-dashboard-format.ts`. `scripts/role-dashboards-smoke.py` checks every figure against raw SQL and the role matrix on a SCRATCH database.
- Admin password reset: `POST /api/PasswordReset {loginId, reason}` (Super Admin -> a School Admin; School Admin -> any other login of their own school, never a Super Admin; nobody resets themselves; other school = 404). Returns the 12-character temporary password once, sets `is_first_login`, revokes the user's refresh tokens, writes `tb_password_reset_audit` (`Docs/smss-password-reset-audit.sql`, run BEFORE the API build that maps it). UI: `features/password-reset` dialog on the employee profile, student profile and Super Admin school list. `scripts/password-reset-smoke.py` = end-to-end check on a scratch DB.
- Login throttling on `POST /Auth/login`: in-memory sliding window, 5 failed attempts per login id and 30 per client address (/64 for IPv6) in 15 minutes (appsettings `LoginThrottle`), then 429 + `Retry-After`; same answer for known and unknown ids; a right password resets the id's count; an admin password reset clears it. Not persistent across restarts, single API instance.
- Report cards and the attendance report PDF never print text below 7 pt (`RcKit.MinFontPt`, `RcKit.Pt`); a test reads the font sizes out of the rendered PDFs.

## School Profile redesign (2026-11-16)
- `SchoolProfileComponent` (`features/school-profile/`) serves two routes: `/school-profile` (own school; EVERY school role may open it, only School Admin sees Edit; the API already returns a limited public profile to other roles, so type/level/board/GSTIN/PAN/status are hidden for them) and `/schools/:schoolId/profile` (Super Admin, always read-only; reached by the "View school profile" button on each Registered Schools row).
- Header counts come from the NEW `GET /api/SchoolRegistration/me/stats` and `GET /api/SchoolRegistration/schools/{id}/stats` (Super Admin): Active students / employees / classes / sections. No Campus card: there is no campus concept in the data model. A failed count shows "—", never 0.

## Academic years S1 + S2 (2026-11; design in Docs/academic-year-config-design.md, RUN-ME scripts Docs/smss-acad-s1-years-RUN-ME.sql and Docs/smss-acad-s2-offerings-RUN-ME.sql)
- S1: `tb_academic_years` gained `closed_at/closed_by/close_note`; the DATABASE now enforces one current year per school (partial unique index) and no overlapping ACTIVE years (exclusion constraint); the current year can't be closed (CHECK). `POST /api/AcademicYear/{id}/close` (body `{note?}`) and `/reopen`; responses carry a derived `state` (CLOSED | CURRENT | UPCOMING | PAST | IN_SESSION), `isClosed` and `usage` counts. Date edits must keep every dated record (attendance, dues, fee lines, events, enrolments) inside the year; a year with data can't be deactivated; a closed year's dates are frozen.
- A CLOSED year refuses (409, `ClosedYear.Message`): class teacher assign/unassign, timetable assign/unassign, attendance submit/correct, homework and class-test create/edit/delete, admission confirm and existing-student entry, Academic Setup saves. Fee payments, voids, receipts and all reads stay open. One query, `dbContext.IsYearClosedAsync`, exposed as `IsYearClosedAsync` on those repositories.
- S2: `tb_academic_year_classes` / `tb_academic_year_sections` say which classes and sections a year offers (capacity per year on the section row; masters unchanged). Backfill = every year x every class/section. New classes/sections are offered in the CURRENT open year automatically; the school's FIRST year offers what already exists; a later year starts empty. Import Masters offers what it creates. The setup checklist, school profile counts, attendance "markable/unmarked" sections and the class-teacher section list read the offering. `GET /api/Classes|Sections?academicYearId=` return only that year's offering.
- API `api/AcademicSetup/years/{y}/classes`: GET (School Admin, Principal) lists every master flagged `offered`; PUT (School Admin) replaces the whole offered set under a per-school advisory lock; withdrawing something with enrolments, a class teacher, timetable slots or a fee structure is 409 with the reasons. Screen: School Setup -> Academic Setup (`/school-setup/academic-setup`).
- Planned (design addendum section I): several timetables per section, ACTIVE one mirrored onto entries (`tt_is_active`) so the teacher double-booking unique index stays in the database.

## Academic years S3 + S4 (2026-11; RUN-ME scripts Docs/smss-acad-s3-subjects-RUN-ME.sql and Docs/smss-acad-s4-schedules-RUN-ME.sql, run AFTER S1 and S2)
- S3 subjects per class PER YEAR: `tb_class_subjects.academic_year_id` (NOT NULL; unique year+class+subject; FK to the class offering so a mapping needs the class offered that year). Backfill: each mapping is kept in every year that offers its class. `tb_section_subject_overrides` = ADD / REMOVE of one subject for ONE section in ONE year (rows are never deleted: status flag). ONE rule, the view `vw_section_effective_subjects` (class mapping - REMOVE + ADD, Active offered sections only) read through `dbContext.EffectiveSubjects()` / `SectionEffectiveSubjects`; timetable, homework, class tests and report marks use it per section, report schemes use the class mapping of their year (`ClassMapping`). Callers without a year get the CURRENT year, with a log line (`ClassSubjectService.ResolveYearAsync`).
- API: `GET|PUT api/AcademicSetup/years/{y}/classes/{c}/subjects` (PUT = the whole class set + the exceptions of its sections, under the per-school lock, one transaction). Closed year: 409. Removing a subject that a timetable slot, homework, class test, entered mark or report-card exam setup uses in that year: 409 with counts (`SubjectRemovalGuard`). The old `api/ClassSubjects` (list / create / delete / bulk) take an optional `academicYearId` and delegate to the same save. `GET api/Timetable/lookups` takes `academicYearId`. UI: Academic Setup -> Subjects tab (`subject-setup` component).
- S4 bell schedules: `tb_period_schedules` (one default per school, partial unique) and `tb_periods` = the SLOTS of a schedule (`slot_type` PERIOD | BREAK, `slot_label`, `slot_order` kept in clock order by `ResequenceAsync`; `period_number` null for a break). DATABASE guards: EXCLUDE overlap of Active slots within a schedule, a break can't hold a timetable entry (`tb_timetable_entries.slot_type` + FK `(period_id, slot_type)`), period number unique per schedule. `tb_academic_year_schedules` (year + optional class + optional day -> schedule); resolution (`ScheduleResolver`): class+day, class, day, everything, then the school's default. No assignment rows = the default schedule everywhere = the old behaviour. Existing periods became the default schedule "Regular"; existing timetable entries still sit on its periods.
- Timetable assign now also refuses a break, and a period of a schedule the class does not follow that day (400). The section grid shows the slots of the schedules the class follows (breaks as rows with `slotType` BREAK; `days` / `applies` say where a slot is valid; `scheduleName` only when schedules are mixed). Changing assignments or the default schedule is refused (409) when it would strand a lesson on a schedule its class no longer follows. A schedule that is the default, assigned, or has entries on its periods can't be deleted. API: `api/PeriodSchedules` (+ `/slots`), `GET|PUT api/AcademicSetup/years/{y}/schedules`; the classic `api/Periods` works on the default schedule's numbered periods. UI: Academic Setup -> Periods and schedules tab (`schedule-manager`, `schedule-assignments`).
- Tests need a template with S1 to S4 applied (`AcademicSubjectsS3Tests`, `AcademicSchedulesS4Tests`). A test that inserts `tb_periods` directly must create a schedule first (`schedule_id` is NOT NULL).

## Academic years S5 + S6 (2026-11; RUN-ME scripts Docs/smss-acad-s5-class-teachers-RUN-ME.sql and Docs/smss-acad-s6-timetables-RUN-ME.sql, run AFTER S1 to S4)
- S5 class teachers with history: `tb_class_teacher_assignments` gained `effective_from` / `effective_to` (null while current) / `assign_reason` / `ended_by` / `end_reason`. Status Active <=> `effective_to IS NULL` (CHECK); one current row per section and year (existing partial unique); the DATABASE refuses overlapping history for a section and year (EXCLUDE on a half-open daterange) and a section the year does not offer (FK). Backfill: contiguous history from `created_at` (India date); the Active row stays current. Assign / reassign / remove run under the per-school `acad-setup` advisory lock: the old row is CLOSED (Inactive, effective_to, ended_by, end_reason), the new one opened; nothing is deleted or edited in place. A teacher who already has another section of the year needs `confirmMultipleSections` (409 naming those sections). `GET api/ClassTeacher/history` returns who / from / to / reason / by whom. Readers still read the Active row only. UI: Academic Setup -> Class teachers tab (`class-teacher-setup`, history drawer); the older Section screen still assigns through the same API (a confirm is only offered on the new tab).
- S6 timetable versions: `tb_timetables` (DRAFT | ACTIVE | ARCHIVED, `is_active` = state ACTIVE, `ever_active` never reset). Exactly ONE active per (year, section) (partial unique). Entries carry `timetable_id` + `tt_is_active` (a MIRROR: FK (timetable_id, tt_is_active) -> tb_timetables (timetable_id, is_active) ON UPDATE CASCADE, so activating flips every entry in the database; application code only sets it from the timetable at INSERT). Teacher double-booking among ACTIVE timetables is impossible in the database: unique index (school, year, employee, day, period) WHERE tt_is_active AND status Active AND employee_id IS NOT NULL. Section slot uniqueness is per timetable. `employee_id` is nullable (`needs_teacher`). The old unique indexes `uq_tb_tte_one_active_per_slot` / `uq_tb_tte_teacher_one_active_per_period` are gone. Backfill: one ACTIVE "Regular timetable" per (year, section) that has entries, holding all its entries (history rows too).
- API `api/Timetables` (School Admin): list, create (blank or copy), rename, `{id}/grid`, `{id}/slots/assign|unassign`, `{id}/validate` (dry run, saves nothing), `{id}/activate` (archives the previous active one in the same transaction under the per-school lock; 409 with the problems), archive / restore, DELETE (drafts that were never active), `{id}/apply-preview` and `{id}/apply` (new independent DRAFTS for other sections of the class; teacher copied only where free, else `needs_teacher`; a slot whose subject the target does not teach is left out; never overwrites; a name clash skips). A draft never blocks anything: clashes are checked among ACTIVE timetables only (at activation, and when an active one is edited; the timetable that activation would replace is not counted). Every write is refused (409) in a closed year.
- ALL readers (`/api/Timetable/class|teacher|my|student/my`, mobile, homework / class-test "does this teacher teach this" checks, report marks) read only `tt_is_active` entries. The original `/api/Timetable/assign|unassign` act on the section's active timetable (created as "Regular timetable" when none exists). Tests that insert entries by SQL use `TtKit` (they need a timetable).
- UI: Timetable page = timetables list per section (`timetable-versions`: create, copy, rename, check, activate with a warning for slots without a teacher, archive, restore, delete draft, Apply to other sections with a preview) + the grid editor for the chosen version (`slot-modal` writes into it; teacher optional there).

## Academic years S7: copy configuration into the next year (2026-11; RUN-ME script Docs/smss-acad-s7-year-copy-RUN-ME.sql, run AFTER S1 to S6; creates only tb_year_copy_log)
- API (School Admin; the school comes from the token): `POST api/AcademicSetup/years/{target}/copy-from/{source}/preview` (same code as the run, ROLLED BACK: nothing written), `.../apply` (body `{parts, confirm:true}`; no confirm = 400) and `GET years/{target}/copy-log` (School Admin + Principal). Parts in dependency order: CLASSES_SECTIONS, SUBJECTS, SCHEDULES, CLASS_TEACHERS, TIMETABLE. Target must be Active and not closed (409), the source may be closed; another school year id is 404.
- Merge only: skip if it exists, never overwrite or delete, masters (classes, sections, subjects, periods, schedules) are only referenced, the source year is never touched. A part only copies what the target already offers (or what an earlier part just added). Class teachers: only still-eligible teachers, effective_from = target start, reason "Copied from <source year>". Timetables become DRAFTS (never active); a slot whose teacher is no longer eligible is kept as needs-teacher. Re-running creates nothing. One tb_year_copy_log row per real run (a FAILED row if it throws); per-school advisory lock.
- Web: `year-copy-wizard` (choose, preview, done) is offered right after a year is created on the Academic Years screen (when another year exists) and from the row button "Copy setup"; Academic Setup shows the last copy (`[data-last-copy]`). Whole-flow proof: fresh school through UI + API, copy, old-year hash unchanged, a fee payment on the closed old year still works.

## Student directory and pending documents (Dec 2026)
- `/student-directory` and `/student-directory/:studentId` (`features/student-directory`, Admission Staff only, locked with STUDENTS): read-only look-up of currently enrolled students. API `GET /api/Student/directory` returns identification fields only (incl. date of birth and primary guardian name); an API test lists the exact JSON property names, so a new field is a deliberate change. Admission Staff still cannot open `/students`.
- "Pending documents" is in the Students menu group for School Admin, Principal and Admission Staff. The Admission dashboard's "Missing documents" card and panel use the same service call as that page (enrolled students); open applications have their own "Applications missing documents" panel.

## WhatsApp usage counts (Dec 2026; no new tables)
- `features/whatsapp-usage/`: a card on the Super Admin school profile (`GET api/Schools/{id}/whatsapp-usage`) and a small one on the School Admin dashboard (`GET api/Dashboard/school-admin/whatsapp-usage`). Counts only; the client owns the purpose labels (`purposeLabel`).
- One message = one count, by its latest attempt: a retry sets `resend_of_delivery_id` to the failed row (today only `ParentAlertService` retries). Any new automatic retry must do the same. Sent = SENT/DELIVERED/READ; LOGGED and SKIPPED count as neither; month = India calendar month.
