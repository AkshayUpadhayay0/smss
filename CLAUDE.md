# SMSS — Project Guide for Claude Code

Multi-tenant School Management SaaS. This folder contains two projects
side by side — read this file fully before touching either:

- `smss-api/` — ASP.NET Core Web API, C#, EF Core, PostgreSQL
- `smss-web/` — Angular frontend
- `Docs/` — reference material, including the full role & workflow
  baseline (ask to see it if a module's scope is unclear)

Both projects are real and working for the features listed below — do
not rewrite working code without a stated reason. Read the actual
current files before changing anything; this doc can go stale, the
code is the source of truth.

## Core development philosophy
Production readiness, scalability, maintainability, security,
multi-tenancy, data integrity, clean architecture, and simplicity over
cleverness. Don't introduce microservices, CQRS, MediatR, Redis,
message brokers, or other heavy infrastructure unless there's an actual
requirement for it — this is intentionally a modular monolith.

Before a large feature: understand it, identify affected
tables/modules/dependencies, flag problems, then implement. Don't
silently change an established decision — state "Previous decision /
New decision / Reason / Impact" if one needs to change.

---

## Backend (smss-api)

### Stack & layering
Controller → Service → Repository → DbContext. Projects:
- `smss_api` — controllers only, thin, no business logic
- `smss_api_service_layer` — dto/ service/ interface/ helper/
- `smss_api_db_layer` — entity/ repository/ interface/ context/

### Database conventions
- PostgreSQL only. `BIGINT GENERATED ALWAYS AS IDENTITY` for DB-generated
  numeric ids. `TIMESTAMPTZ` for timestamps. No `gen_random_uuid()`.
- Entities use explicit `[Table("...", Schema = "public")]` and
  `[Column("...")]` attributes (no EF naming-convention package).
- `tb_` prefix = tenant/business tables, carry `school_id` where
  relevant. `lut_` prefix = global lookup/master tables, no tenant.
- **Never hardcode status or role ids.** Always resolve by name from
  `lut_status` (e.g. "Active" + stype "general status") or `lut_roles`
  (e.g. "School Admin") — sids/role_ids are not stable across
  environments.
- "Delete" generally means toggling an `isactive`/`status_id` flag, not
  removing the row — see School's toggle-status pattern below. The ONE exception is a whole school (30 Dec 2026):
- **Permanent school deletion** (Super Admin, Registered Schools; script 44 `Docs/smss-delete-school-RUN-ME.sql`, BEFORE the API build):
  `GET api/superadmin/schools/{id}/deletion-preview`, `POST .../delete` `{schoolCode, password, reason}`. Only an Inactive school; never the platform school;
  never one with a subscription payment. The rules and the delete are in `public.smss_delete_school` (one statement, all or nothing), which finds the tables
  from the catalog: a new school table needs `school_id` or a NOT NULL foreign key to one, or it is not deleted with the school. A new append-only delete
  trigger needs the same `WHEN smss.deleting_school` exception. Upload folders are removed after commit; `tb_school_deletion_log` keeps who / why / counts.

### API response contract — every endpoint returns this shape
    { "status": bool, "statusCode": int, "message": string, "data": T|null }

### Known quirk
`PATCH` requests get silently blocked somewhere in this dev environment
(not CORS, not the API itself — root cause never fully isolated). All
non-idempotent single-purpose actions (toggle-status, logo upload,
logo remove, enquiry status change) use `POST` instead, by convention, on this project.

### What's built and working
- **School registration** (`SchoolRegistrationController`): (since 2 Dec 2026 it also creates the school's CURRENT academic year, named by the server, in the same transaction; see `Docs/year-scoped-masters-design.md`) tb_schools,
  tb_school_contacts, tb_users, tb_user_roles. `POST /register` creates
  school + contacts + login user + role assignment in one transaction.
  `school_code` immutable after creation. `school_status_id` is NEVER
  client-settable — server defaults new schools to Active (resolved by
  name). `POST /schools/{id}/toggle-status` flips the SCHOOL's status
  Active/Inactive and does not change any login user's status (the
  school's status alone gates sign-in for its users).
  `GET /schools`, `GET /schools/{id}`, `PUT /schools/{id}`.
- **Resend welcome** (Super Admin, Registered Schools list; `SchoolsController`): `POST api/Schools/{schoolId}/resend-welcome` sets a NEW temporary password through the existing `PasswordResetService`
  (hash, `is_first_login`, sessions revoked, audit row in `tb_password_reset_audit`), emails it to the primary contact's email (else the school email) and queues the `school_welcome` WhatsApp again
  through `SchoolWelcomeNotifier`. The School Admin login is the user whose id equals the school id, read from the database, never from the request. The response holds NO password, only per-channel
  results (WhatsApp QUEUED / SKIPPED(NO_NUMBER) / FAILED, email SENT / SKIPPED(NO_EMAIL) / FAILED); each channel fails alone. Limit 3 per school per 24 hours, counted from the audit rows whose reason
  starts with `Resend welcome` (that row also gets the per-channel result): there is no extra table and no migration. `GET` on the same route gives the dialog its masked email and number. Registration,
  login and first-login enforcement are unchanged.
- **Logo upload**: `POST /schools/{id}/logo` (multipart, field "file"),
  `POST /schools/{id}/logo/remove`. Stored at
  `uploads/{schoolCode}/logo/logo_<timestamp>.<ext>`, served at
  `/uploads/{schoolCode}/logo/...`. Max 2MB, PNG/JPG/WEBP, signature
  checked (not just extension). `logoUrl` is server-controlled, never
  accepted from register/update payloads.
- **Master data** (`MasterDataController`): countries/states/districts/
  cities are READ-ONLY (LGD hierarchy, composite keys cid/sid/did/
  cityId). board-types, school-types, school-levels have full CRUD +
  toggle-status (isActive boolean). status (lut_status) — confirm
  current read/write state in Swagger before assuming. role (lut_roles)
  — has two special rules: protect system/seed roles from deactivation,
  block deactivating a role that has active users assigned.
- **Auth** (`AuthController`): login, refresh, logout, me,
  change-password. JWT bearer, config in appsettings `Jwt` section.
  `[Authorize(Roles = "...")]` attributes are CURRENTLY COMMENTED OUT
  across controllers for testing — re-enabling them is a pending task,
  do NOT re-enable blindly without confirming the exact role string
  format the token actually carries (check a real decoded token).
- **Super Admin bootstrap** (`SystemSetupController`): one-time
  `POST /bootstrap-super-admin`, guarded by `X-Setup-Key` header +
  config `Bootstrap:Enabled` flag + a check blocking it once any Super
  Admin exists. A Super Admin already exists (org_user_id SUAD01) —
  this endpoint should now be effectively retired; don't re-trigger it
  casually, and double-check `Bootstrap:Enabled` is `false` in a shared
  environment.
- **Email**: MailKit/Gmail SMTP, wired into school registration
  (credentials emailed to primary contact or school email) and Super
  Admin bootstrap (welcome email, no password). Failures are logged,
  never block the main response — this pattern (don't let a
  non-critical side effect fail the primary operation) should be
  followed for any future "also send an email/notification" feature.
- A test school exists: `sch2026006` (First Test School, code
  12345678910) with a working School Admin login.

### What's NOT started yet
- Re-enabling `[Authorize(Roles = ...)]` (blocked on confirming token
  role claim format — this is the first thing to nail down)
- RBAC via permissions rather than hardcoded roles (long-term intent,
  see Docs/ for the full baseline — not urgent yet)
- Everything for Core School Masters (see Angular section) — these are
  new tables, not yet designed or built on the API side at all
- Student/Employee/Attendance/Exam/Fee modules — out of scope for now

---

## Frontend (smss-web)

### Stack & conventions
- Angular, standalone components only (no NgModules)
- Signals for state (`signal()`, `computed()`, `toSignal()`), not
  plain fields + manual change detection
- Reactive Forms, SCSS, `ChangeDetectionStrategy.OnPush` everywhere
- Feature route files mounted at ROOT path (e.g. `/schools`, not
  `/organization/schools`)
- `environment.apiUrl` for the backend base URL (dev: `https://localhost:7037`)

### Design system
Violet/purple primary (~#7C5CFC), white sidebar + topbar, light-gray
content background with white rounded cards, generous border radius
(8–12px), icon-prefixed buttons, status shown as colored pill badges.
See `shared/components/` for the built library: page-header, card,
button, input, select, table, pagination, icon, plus ToastService and
ConfirmDialogService. `MasterDataService` in `core/services/` caches
all lookup data and exposes `SelectOption[]`-mapping convenience
methods for direct use in `<app-select>`.

### What's built and working
- Auth layout + main layout (sidebar/topbar/router-outlet), login flow
  functional end to end
- School Registration: list (search/sort/paginate/status badge/
  view/edit/toggle-status), add/edit/view form (cascading location
  dropdowns, dynamic contacts FormArray, logo upload with preview,
  one-time credentials panel after registration)
- Master Data admin screens for board-type, school-type, school-level
  (generic config-driven list+form-dialog pattern) — status and role
  masters' frontend state should be confirmed against the backend
  before assuming they're done

### KNOWN BUG — fix before building more school-side screens
A logged-in School Admin can currently see and open Super Admin-only
menu items (Registered Schools, Masters) because nothing filters the
sidebar or guards routes by role. This is the next task. Needs: (1)
confirming where the role actually lives in the login/me response or
JWT claims (check both backend DTOs and a real decoded token — don't
guess), (2) a single ROUTE_ROLES config read by both the sidebar menu
and a role-aware route guard (never duplicate the role list in two
places), (3) fail-closed behavior for any route not explicitly listed.

### Planned: School Admin UI flow (not built yet)
After a School Admin logs in: (1) School Dashboard — stats like total
students/employees/fee collection this month/expenses/profit this
session (defer real numbers until the underlying modules exist — don't
fake data); (2) School Profile page — school completes remaining
details; (3) User Profile page — shows the school's primary contact
(also treated as an employee).

### Planned: Core School Masters (not built on either side yet)
When a school first registers, before anything else they set these up.
Tentative global-vs-school-owned classification (CONFIRM with the user
before building any of these — getting this wrong means a painful
migration later):

| Master | Likely scope |
|---|---|
| Academic Year | school-owned (`tb_`, carries school_id) |
| Class | school-owned |
| Section | school-owned |
| Subject | school-owned |
| Employee Designation | school-owned |
| Employee Department | school-owned |
| Admission Type | global (`lut_admission_type`, Super Admin) — reclassified from school-owned; see `Docs/smss-admission-type-global.sql`. Schools read active types via `GET /api/AdmissionTypes` |
| Religion/Caste Category | global (`lut_`), school opts in/out |
| Blood Group | global |
| Gender | global |
| Document Type | school-owned (`tb_document_types`) — reclassified from global; the earlier lut_document_type version was removed |
| Student Category | global (`lut_student_category`) — reclassified from school-owned; the earlier tb_student_categories version was removed |
| Class-Subject Mapping | school-owned |
| Class-Section Mapping | school-owned |
| Teacher-Subject Mapping | school-owned, BLOCKED on Employee/Teacher module not existing yet |

Build order once RBAC is fixed: School Profile + User Profile → Academic
Year → Class → Section → Class-Section Mapping → Subject →
Class-Subject Mapping → Employee Department/Designation → Student
Category → Admission Type. Global masters (Gender, Blood Group,
Religion/Caste) can reuse the existing Super-Admin
generic master-list pattern.

---

## Public website & enquiries (landing site, Contact Us, Request a Demo)

A marketing site lives inside the SAME Angular app. Visitors submit Contact Us / Request Demo forms; the Super Admin handles them.

**Frontend**
- `features/public/` — `public.routes.ts` (PUBLIC_ROUTES: `/`, `/contact`, `/request-demo`, `/privacy-policy`, `/terms`) inside
  `layout/public-layout.component` (header + footer). Mounted FIRST in `app.routes.ts`; anything it does not match falls through to
  the login and signed-in branches. `/` has `publicGuard` (= `guestGuard`): a signed-in user is sent to `/dashboard`.
  `components/enquiry-form` is the one reactive form behind both pages (route data `type`: CONTACT | DEMO); `PublicEnquiryService`
  turns failures into a generic message (never technical detail). There is NO pricing anywhere, by decision.
- ALL company details (name, email, phone, address, social) live in `core/config/site.config.ts` only. Landing copy: `features/public/config/landing.content.ts`.
- Public pages use primary-600/700 for text and buttons (the brand #7C5CFC is below 4.5:1 on white) and the global `pub-*` classes in `styles/_public.scss`.
- `features/enquiries/` — Super Admin only: list (`/enquiries`, tabs All/Demo/Contact, status/search/date filters, server paging), detail dialog
  (status, admin notes, mailto/Call, confirmation before SPAM/CLOSED), dashboard tiles (`enquiry-widgets`), and the NEW-count badge on the
  sidebar item (`NavItem.badge`, `EnquiryService.summary`). `/enquiries` is in ROUTE_ROLES (Super Admin).

**Backend**
- `tb_enquiries` (script: `Docs/smss-enquiries.sql`, safe to re-run) — platform-level, NO `school_id`. One table, `enquiry_type` CONTACT | DEMO.
  `status` is a string code (NEW, CONTACTED, DEMO_SCHEDULED, CLOSED, SPAM) with a CHECK and C# constants (`EnquiryStatuses`), not `lut_status`
  (which only holds Active/Inactive). `handled_by_user_id` is set from the token, never the request.
- `POST /api/public/enquiries` (anonymous, `PublicEnquiriesController`): validation in `EnquiryRules` (mirrors the Angular form; the server is the authority),
  honeypot field `website` (filled = normal success answer, nothing stored), per-IP fixed-window rate limit (`RateLimiting:PublicEnquiries`, 429 in the standard wrapper).
- Super Admin (`SuperAdminEnquiriesController`, `[SuperAdminOnly]`): `GET /api/superadmin/enquiries`, `/summary`, `/{id}`, and
  **`POST /{id}/status`** — a POST, NOT a PATCH, because PATCH is blocked in this dev environment (see Known quirk). Role is matched by role NAME
  (the JWT carries names, not codes); `SuperAdminOnlyAttribute` is the one place that decides it.
- Client IP: `UseForwardedHeaders` runs first. X-Forwarded-For/-Proto are trusted ONLY from `ForwardedHeaders:KnownProxies` / `KnownNetworks`
  (loopback otherwise; `ForwardLimit` default 1). `ClientAddress.PartitionKey` is the rate-limit bucket (IPv6 grouped by /64). Behind a proxy or load
  balancer you MUST list its address, or every visitor shares one bucket.
- CORS: allowed web origins come from `Cors:AllowedOrigins` (array; env `Cors__AllowedOrigins__0`, `__1`, ...). Development defaults to `http://localhost:4200`;
  outside Development the API REFUSES TO START with none configured (`StartupConfigGuard`), and `*` is not accepted. Never `AllowAnyOrigin`. Details: `Docs/configuration.md`.

**School map + Privacy Policy** (script: `Docs/smss-partner-schools.sql`, adds `tb_schools.show_on_website`, default FALSE)
- `GET /api/public/school-map` (anonymous, `PublicSiteController`) returns latitude and longitude ONLY (rounded to 3 decimals) of Active schools that have both and "Show on website" on; never the platform school. Config: `PartnerSchools:CacheSeconds`, rate limit `RateLimiting:PublicPartnerSchools` (old names, kept). Super Admin switch: `POST /api/superadmin/schools/{id}/website-visibility` `{show}` (drops the cache). `GET /api/public/site-settings` gives the trial length (the website no longer shows it). The old partner-schools list and logo strip are gone.
- Landing page = `public/pages/landing/` (one component per section). The map (`school-map.component`) draws red location pins only (no names or popups), in the browser, when the section nears the screen. It is a hybrid: Esri satellite tiles plus road and place-name layers, used WITHOUT a key (the user's choice on 11 Dec 2026; confirm Esri's terms or add a key before launch). The live transport map stays on OpenStreetMap; both providers are named only in `core/config/map.config.ts`. Paid features carry a "Paid" mark. Owner's rule (24 Dec 2026, replaces "free forever"): FREE TO START. Registration is free with no credit card, core modules are usable from the start, locked-by-default modules are paid add-ons, a school uses SMSS free until a per-student subscription is set up with it (terms agreed first, 30 days' written notice before the first invoice; the words and the number are `FREE_UNTIL_SUBSCRIPTION` / `NOTICE_DAYS` in `plans.ts`), nothing bills automatically and no price is published. Nothing in the code enforces the notice period. Never write that the product is free for good (`scripts/claims.test.mjs` and the prerender check fail). The core/paid list is `public/config/plans.ts` (page `/free-school-management-software`); `npm run build` stops if it differs from `FeatureCodes.PaidByDefault`. Privacy page = `pages/privacy-policy.component` (covers the website AND the mobile app incl. driver live location; date = `PRIVACY_LAST_UPDATED` in site.config.ts). The developer name is the ONE constant `DEVELOPER_NAME` in site.config.ts: `npm run build` refuses to run while it is still the `<<PUT EXACT DEVELOPER NAME ...>>` placeholder. Deploy steps: `Docs/DEPLOY-CHECKLIST.md`.

**Self-service registration** (script 40, `Docs/smss-school-registration-requests-RUN-ME.sql`)
- Public: `POST /api/public/school-registrations` (+ `/verify`, `/resend`): form, 6-digit email code, then a request in `tb_school_registration_requests` (no `school_id`). Since 16 Dec 2026 a right code CREATES the school at once (user's decision; `SchoolRegistration:AutoApprove`, default true). The request stays PENDING only if that setting is false or creation fails. Duplicates (UDISE code, email) are told only after the code is verified; the code email carries nothing the visitor typed.
- Super Admin: `api/superadmin/school-registrations` (list, summary, detail, `POST /{id}/approve`, `/reject`). Approval calls `SchoolRegistrationService.RegisterSchoolAsync`: there is NO second registration path. A rejection reason is emailed to the applicant. Rejected requests are deleted 90 days after the decision (on the next form submission, like unverified ones); approved ones are kept.
- Web: `/register` (public, prerendered; `features/public/pages/register`) and `/school-registrations` (Super Admin review screen, `features/school-registrations`, waiting-count badge on its menu item). An approval shows the same one-time password panel as Add School.

**SEO / prerender (public pages only)**
- `@angular/ssr` with `outputMode: "static"`: `/`, `/contact`, `/request-demo`, `/privacy-policy`, `/terms` are prerendered to HTML at build time
  (`app.routes.server.ts`; no Node server in production), as are `/register` and the six `/software/...` pages (words in `public/config/software/`). `/login` and the whole signed-in app stay client-rendered. A new public page needs entries in
  PUBLIC_ROUTES, `app.routes.server.ts` AND `scripts/public-paths.mjs`. robots.txt blocks by prefix, so keep feature pages under `/software/` (the build fails on a clash). Host config: `Docs/nginx-website.conf`.
- **Hosting requirement:** unknown URLs (every signed-in route and `/login`) must fall back to **`index.csr.html`**, NOT `index.html` (which is the prerendered home page).
  Serve with gzip/brotli (the framework chunk is ~320 KB raw; Lighthouse performance is ~77 without compression, ~97 with).
- `SeoService` (`core/services/seo.service.ts`) sets title, description, canonical, Open Graph, Twitter and robots from route `data.seo`;
  a route WITHOUT `seo.index: true` is `noindex, nofollow` (fail closed). Landing JSON-LD (Organization + SoftwareApplication) is route data too.
- `npm run build` runs `scripts/seo-files.mjs` first: it regenerates `public/robots.txt` (Disallow for every top-level segment found in ROUTE_ROLES, plus `/login`)
  and `public/sitemap.xml` from `siteUrl` in `src/environments/environment.ts`. Set the real `siteUrl` before deploying. Plain `ng build` skips it. `public/robots.txt` and `public/sitemap.xml` are generated and git-ignored (not in the repo): **deploys must use `npm run build`, never bare `ng build`**, or the site ships without them.
- Any browser-only API in shared/core code must stay guarded (try/catch or `isPlatformBrowser`): the public pages are rendered in Node.

**Placeholders still to replace:** privacy/terms text (marked "to be reviewed"; `/terms` is noindex and out of the sitemap until replaced), `public/og-image.png`, the logo, `siteUrl`.

---

## School finance (stages 1 to 5 and 7: salary, payroll, expenses, income, transactions, cash book, reports, salary slips)
Script 33 (`Docs/smss-fin-s1-salary-payroll-RUN-ME.sql`) before this API build. `api/SchoolFinance` is the ONLY thing that returns a school employee's salary (School Admin, Accountant); never add a salary field to an employee DTO, list, report or export
(`SchoolSalaryLeakTests` fails). The one other place is the salary TOTAL on the School Admin's own dashboard (`GET api/Dashboard/school-admin`, `money`), built from the ledger query. Only a School Admin revises salaries; an Accountant can't mark or void their own salary payment.
A driver is an employee (same id; script 35, `Docs/drivers-as-employees-design.md`): the person is on `tb_employees`, `tb_drivers` holds licence / vehicle / driver status, and "working" (`WorkingEmployees`) plus an Active driver record decides driving and sign-in. Add Driver takes the salary write-only, like the employee form.
Script 34 too (registration writes finance categories). Expenses / income: amounts locked, void with reason, earlier month = School Admin only.
The transactions list and cash book are ONE query over the source tables (`SchoolLedgerRepository`); never add a copied transactions table. Decisions and later stages: `Docs/school-finance-design.md` section 8.
Stage 6 (script 36, `Docs/smss-fin-s6-refunds-RUN-ME.sql`): a fee refund (`tb_fee_refunds`, `RFD-` voucher) is its own money-out entry linked to a payment; School Admin only to record or void, never above the payment total minus its Active refunds, and it never changes the payment, allocations, receipt or dues. A payment with an Active refund cannot be voided; a fee receipt dated in an earlier month is voided by a School Admin only (`VoidPaymentAsync(..., isSchoolAdmin)`: the one change to the fee write path). Refunds are one more branch of `SchoolLedgerRepository`; salary slips print the snapshot on `tb_salary_payments`.
Reports (`reports/summary`) take a whole financial or academic year only, and give the Principal totals and nothing else: never add a date range or a breakdown for that role.

## Vehicle earnings (30 Dec 2026, `Docs/vehicle-earnings-design.md`)
Script 45 (`Docs/smss-student-bus-RUN-ME.sql`): `tb_student_transport_vehicles` says which bus an assignment used from a date; a trigger on `tb_student_transport` writes it, `api/StudentBuses` changes it (School Admin writes, Principal reads). It never touches fees or dues.
V2, script 46 (`Docs/smss-vehicle-costs-RUN-ME.sql`): `tb_school_expenses.vehicle_id` (the one part of a saved expense's money record that can be corrected, through the Edit `PUT`, which replaces description, reference and vehicle), `tb_finance_categories.is_transport`, and `tb_salary_payments.vehicle_id` (the driver's bus, copied when the salary is recorded).
V3: the report (Finance > Vehicle Earnings, `api/SchoolFinance/reports/vehicle-earnings`, `VehicleEarningsService`): School Admin and Accountant only (it holds driver salaries), needs Finance AND Transport, read only. Transport money is a due whose fee type has system key TRANSPORT and belongs to the bus of the due date; late fees, tax and voided entries are never counted.

## Fee concessions at admission (21 Dec 2026)
Previous decision: a concession is never ASSIGNED to a student, only chosen when a payment is collected (`StudentFeeService.ApplyConcessionAsync` stays retired). New decision: Confirm Application's Fee Configuration step may tick any active concession (`ConfirmAdmissionRequestDto.ConcessionIds`); they are written to `tb_student_fee_concessions` (remarks "Applied at admission", year = the application's year) BEFORE the first fee-item sync, so the installments are already discounted and payment collection needs no choice. Failure is a warning only. The Collect Payment concession dropdown is unchanged (the school may still apply one there). Add Existing Student has no such step. Siblings = other active students sharing a guardian (`Siblings` on the admission detail and the student profile).

## Per-school feature lock (scripts 38 and 39, `Docs/feature-lock-design.md`)
Every school module except Dashboard, School Profile and School Setup can be locked per school (Super Admin, school profile). A new API controller needs `[RequireFeature("CODE")]` or a place on the never-locked list in `FeatureLockTests`; every lockable screen's route belongs in `smss-web/src/app/core/config/features.ts`. Locking deletes no data.

## Production checklist (every new environment)
- `Cors:AllowedOrigins` includes the website origin(s) (e.g. `https://smss-erp.digital`, plus `www` if used); the API refuses to start without any outside Development. Env: `Cors__AllowedOrigins__0`, `__1`, ...
- `siteUrl` (and `apiUrl`) set to the real values in the production environment file (`src/environments/environment.ts`); build with `npm run build`.
- On each new database run `Docs/smss-enquiries.sql` and `Docs/smss-partner-schools.sql` (both safe to re-run) BEFORE starting an API build that maps those tables.
- Set `DEVELOPER_NAME` in `core/config/site.config.ts` (exactly as on the Play Console); keep the Privacy Policy text in step with what the code does (it is what Google Play reviews). Full ordered steps: `Docs/DEPLOY-CHECKLIST.md`.
- Only school logos are served from `/uploads` (`UploadsAllowListMiddleware`); other files are in the private store. After any restore that lacks the `uploads` folder, re-upload the school logos (rows in `tb_schools.logo_url` then point at missing files; the public site falls back to initials).
- `ForwardedHeaders:KnownProxies` lists the real proxy / load balancer (otherwise every visitor shares one rate-limit bucket); `Bootstrap:Enabled` is `false`; hosting falls back unknown URLs to `index.csr.html`.

## House rules (apply to both projects)
- Don't build features not yet requested — current scope is
  registration + master data + auth, nothing from Students/Attendance/
  Exams/Fees yet
- Ask before any decision that's expensive to undo (schema choices,
  tenant-isolation boundaries, auth model changes) — don't guess
  silently on these
- DTOs never expose entities directly; blank optional strings become
  null server-side before validation (empty "" fails
  `[EmailAddress]`/`[Url]`)
- When changing API responses or DTO shapes, check smss-web for every
  place that shape is consumed — keep both sides in sync in the same
  change, don't let them drift


Reference docs/roles-workflow.md for the complete role/workflow baseline (roles, permissions, 
module sequencing). Every new table, API, or screen should map back to it. Section 27 has the 
Fee Setup module schema.