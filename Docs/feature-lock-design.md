# Per-school feature lock

Round 1 (seven paid features) built 10 Dec 2026. Round 2 (every school module lockable, per-school override) agreed the same day, branch `10Dec`. Investigations: `Docs/feature-lock-phase1.md`, `Docs/feature-lock-extension-report.md`.

**Round 2 progress:** (1) database and API: **done**. (2) Super Admin card and menu: **done**. (3) dashboards and shared screens: **done**. (4) mobile: **done** (not yet run on a device or released).

## What it does

Only the Super Admin locks or unlocks a feature for a school, from the school profile (`/schools/{schoolId}/profile`).

| Area | Code | Open by default |
|---|---|---|
| Students | `STUDENTS` | yes |
| Students | `PROMOTION`, `STUDENT_LEAVING` | yes |
| Students | `SECTION_CHANGE`, `TRANSFER_CERTIFICATES` | **no** |
| Fees | `FEE_SETUP`, `FEES` | yes |
| Fees | `FINANCE` (payroll, salaries, expenses, income, cash book, reports, refunds) | **no** |
| Academics | `TIMETABLE`, `ATTENDANCE`, `HOMEWORK`, `ASSESSMENTS` | yes |
| Academics | `EXAMINATIONS` | **no** |
| Staff | `EMPLOYEES`, `LEAVE` | yes |
| Communication | `NOTICES`, `CALENDAR` | yes |
| Transport | `TRANSPORT`, `LIVE_TRACKING` (Live Dashboard, driver app, My Bus) | yes |
| Operations | `INVENTORY` | **no** |

Never locked: Dashboard, School Profile, School Setup, My Profile, sign-in and password.

## The rule

- With no row in `tb_school_features`, a feature follows `lut_features.is_default`.
- A school row overrides it: locked (`is_enabled` false), open (true), or on trial (true with `enabled_until`; India date, the last day included).
- An ended trial is **locked**, even for a feature that is open by default.

It is read on every request: no scheduler, no cache across requests. Subscription status plays no part. Locking deletes no business data; unlocking shows it again.

**Actions** (each audited, one row per feature changed): unlock, trial, lock, "Use default" (removes the school's row), and for all at once:

- **Unlock all:** everything open with no end date.
- **Lock all:** everything locked, Students, Employees and Fees included.
- **Trial all:** only the features locked at that moment. It never takes away, on its end date, something the school already has.

## Decisions (10 Dec 2026)

1. Assessments are not part of Examinations.
2. Fee refunds are locked with Finance.
3. Promotion and Student Leaving are open for new schools, and can be locked per school.
4. **A.** Students locked, Fees open: the student list, profile, search and photo stay readable; adding, editing, admissions and imports are refused.
5. **B.** Fee Setup locked: the setup checklist drops its two fee steps, so a new school is not stuck.
6. **C.** Fees locked: no daily fee reminder for that school.
7. **D to G.** Trial all touches only locked features; an ended trial locks; there is a "Use default" action; Lock all includes everything.
8. **H.** Fees locked: existing receipts can still be viewed and reprinted.
9. **I.** Transport locked: a student's transport can still be removed.
10. **J.** Live Tracking locked: a trip already in progress can still be ended.

## Changes to earlier behaviour

| Previous | New | Reason | Impact |
|---|---|---|---|
| Every school had every module | Five modules are locked for newly registered schools | They are paid features | Existing schools keep everything |
| The response envelope is `{status, statusCode, message, data}` | It may also carry `code` (only `FEATURE_LOCKED`) | To tell a locked feature from a role refusal | Additive; left out when empty |
| A school row could only open a feature; a default feature could not be locked | A school row forces open or locked | Per-school locking of any module | `tb_school_features.is_enabled` (script 39) |
| Fee Setup locked refused the tax types list and the late-fee rule | Both reads stay open | Collecting fees needs them while Fee Setup is locked | Setting them up is still refused |
| Every endpoint of a feature is refused | A few reads other modules need, and ways to wind something down, stay open | One lock must not break another module | Each exception is marked `[OpenWhenLocked("reason")]` and listed by name in `FeatureLockTests` |

## Database

- Script 38 (`Docs/smss-feature-lock-RUN-ME.sql`): `lut_features`, `tb_school_features`, `tb_school_feature_audit`; grants the seven paid features to every school existing at its first run, except `SUAD0000001`.
- Script 39 (`Docs/smss-feature-lock-modules-RUN-ME.sql`): `is_enabled`, `feature_area`, 13 more features (open by default), audit action `RESET`. It removes any trial date on a default-open feature (without effect before, it would lock the school under the new rule). Existing schools see no change.

Take a `pg_dump` first, and run each script **before** the API build that needs it. Both print `ALREADY MIGRATED` on a second run. **After locking anything with the round 2 build, do not go back to the round 1 build:** it reads a locked row as unlocked.

## API

- `[RequireFeature("CODE")]` on a controller or action. The school comes from the token. Refusal: HTTP 403, "This feature is only available in the paid version.", `code: "FEATURE_LOCKED"`. Role checks are unchanged.
- `GET /api/SchoolFeatures/my`: the open codes of the caller's school.
- Super Admin only, under `/api/superadmin/schools/{schoolId}/features`: `GET` (all twenty with area, state `UNLOCKED` / `TRIAL` / `LOCKED`, `hasOverride`); `PUT` `{featureCode, unlocked, enabledUntil?}`; `POST /reset` `{featureCode}`; `POST /all` `{action: UNLOCK_ALL | LOCK_ALL | TRIAL_ALL, enabledUntil?}`. A trial date in the past is refused.

**Stays open when its feature is locked:**

| Feature | Still works | Why |
|---|---|---|
| Students | student list, profile, search, photo, ID card, documents and guardian details (read); the student's own profile | Fees, certificates and other screens need them |
| Fees | payment history and receipts; the student's and parent's fee view (it carries the receipts) | H |
| Fee Setup | the tax types list and the late-fee rule (read); the admission form's fee preview belongs to Fees' controller and stays open | The payment screen needs them, or tax and late fees would silently stop |
| Timetable | a teacher's own lessons; a section's subjects and teachers | Homework and Assessments pick from them |
| Attendance | a section's roster; "my sections" | Student Leave picks from them |
| Employees | list, lookups, photos, own profile | names and pickers elsewhere |
| Transport | view and remove a student's transport | I |
| Live Tracking | the driver's own record; ending a trip | J |

Inside open endpoints: with Finance locked a sent salary is refused (an omitted one is kept) and the School Admin dashboard sends no expense figures; the Principal dashboard sends no results with Examinations locked; year copy leaves out the fee structures, report schemes, timetables and holidays/events parts of locked features; a promotion run assigns no transport while Transport is locked; fee reminders and the setup checklist as in B and C.

## Warnings on the card

- Locking **Timetable** stops teachers posting homework, tests and marks in a new school or a new year.
- **Fee Setup** is needed for transport billing, and for a new year's fee structures.
- Locking **Employees** also stops salary changes (they are made on the employee's page).
- Locking **Students** stops new students everywhere. Locking **Promotion** stops the year rollover. Locking **Student Leaving** means leavers cannot be recorded.

The confirmation before a lock, a trial on an open feature, "Use default" (when it takes the feature away) and Lock all names what else is affected. The Timetable and Fee Setup notes are also shown on the card all the time. The texts are in `school-features/feature-warnings.ts`.

## Screens

- **Super Admin** card: features grouped by area; Unlock, Trial, Lock and Use default on each; Unlock all, Trial all and Lock all above, each confirmed.
- **Staff** see a locked menu entry with a lock; clicking it shows the message. A typed URL opens `/feature-locked`. A Store Keeper with Inventory locked lands on that page (no redirect loop).
- **Students and parents** do not see locked entries, in the menu or in search, and a typed URL goes to their home page.
- Parents' links and child tabs of locked features are hidden (Profile and Fees always show). With Notices locked there is no bell and no unread count is asked for.
- Not listed as locked routes, on purpose: the student list and a student's page (A), and My Fees (H).
- On every dashboard and shared screen, a locked module's cards, tabs, buttons, links, fields and alerts are hidden, and its API is not called. Nothing says "unavailable" and no error shows.
- A dashboard with everything hidden says so calmly (`app-plan-note`): staff read that the other modules are not part of the school's plan; students are not told about plans.
- **Fees locked:** fee screens show existing receipts only (staff: a student's Receipts tab, and the Accountant's last 10 payments; students and parents: Receipts). No dues, collecting, voiding or refunds.
- **Transport locked:** a student's page shows transport only when one is assigned, with "Stop transport" as the only action.
- **Still shown with Fees locked, on purpose:** the unpaid-dues blocks on Promotion, Student Leaving and Transfer Certificates (the server enforces them, and the override is needed), and the class fee preview on the admission forms.
- `features/dashboard/all-locked.spec.ts` opens each web role's screens with everything locked and fails on any other API call, link into a locked screen or error text.
- The route list is in one place: `smss-web/src/app/core/config/features.ts`. If the web cannot read the school's list, screens stay as they are and the API still refuses.

## Mobile app

The code is in `smss-mobile/src/features/lock/`.

- **When the list is read:** at launch (a role's screens wait for it) and on every resume, before any screen refreshes. If a call is refused because a lock changed while the app was in front, the list is read again at once. If the list cannot be read, screens stay as they are and the API still refuses.
- **Teacher, student, parent:** locked tabs, cards, buttons and chips are hidden, their routes lead back to Home, and their APIs are not called. A Home with nothing left says so calmly.
- **Fees locked:** the parent's child page has a Receipts tab with existing receipts only; no fee tile, due chips or instalments.
- **Live Tracking locked (driver):** no start, resume or location setup. A running trip can be ended. When the app learns of the lock it stops sending the location; the trip stays open until the driver ends it. When it learns of an unlock while that trip is still open, it carries on by itself with the same trip token (it never starts a new trip).
- **Students:** My bus is hidden with Live Tracking locked.
- **School Admin (mobile):** the same choices as the web dashboard. Total students stays; fee, money, attendance, admissions, employees and vehicles cards follow their locks.

## Adding or moving something

A new controller needs `[RequireFeature]` or a place on the never-locked list in `FeatureLockTests`. A new screen needs its route in `features.ts`.

## Known effects of a lock

- Fees locked: an Accountant has no student list, so they reach receipts only through the students in the last 10 payments on their dashboard. A School Admin can open any student.
- A payment that has an Active refund cannot be voided while Finance is locked, because the refund cannot be voided.
- The employee joining-date check can ask for a salary payment to be voided first, which is not possible while Finance is locked.
- Transfer Certificates need a leaving or promotion outcome. If Student Leaving and Promotion are both locked, only outcomes recorded earlier qualify.
- Examinations locked: students and parents also lose report cards that were already published, until it is unlocked.
- Mobile apps installed before this change do not know the lock: locked screens show the refusal message and the money cards read "Unavailable" until the app is updated. Nothing has been released yet.
- Live Tracking locked: location updates of a running trip are answered normally and nothing is stored (one row lookup per update, no cache), so an app that has not learned of the lock shows no error. The position stored before the lock is kept.
