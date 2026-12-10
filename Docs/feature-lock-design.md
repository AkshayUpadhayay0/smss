# Per-school feature lock

Agreed and built 10 Dec 2026 (branch `10Dec`). Investigation that led to it: `Docs/feature-lock-phase1.md`.

## What it does

Seven features can be locked for a school. Only the Super Admin locks or unlocks them, from the school profile (`/schools/{schoolId}/profile`, Features card). Everything else, including Fees and Fee Setup, is always open.

| Code | Feature | New school |
|---|---|---|
| `EXAMINATIONS` | Examinations and report cards | locked |
| `FINANCE` | Payroll, salaries, expenses, other income, transactions, cash book, finance reports, fee refunds | locked |
| `INVENTORY` | Inventory | locked |
| `SECTION_CHANGE` | Change Section | locked |
| `TRANSFER_CERTIFICATES` | Transfer Certificates | locked |
| `PROMOTION` | Promotion | **open** |
| `STUDENT_LEAVING` | Student Leaving | **open** |

## The rule

A feature is open for a school when:

- `lut_features.is_default` is true, **or**
- the school has a row in `tb_school_features` whose `enabled_until` is empty (permanent) or is today or later (trial; India date, the last day included).

It is read on every request. There is no scheduler and no cache across requests: a trial ends on the first call after its last day, and a Super Admin change applies at once. Subscription status plays no part: an unpaid invoice or an ended subscription trial locks nothing, and a subscription trial opens nothing.

Locking deletes no business data. Unlocking shows it again.

## Decisions (10 Dec 2026)

1. Assessments (class tests) and My Results are **not** part of Examinations. They stay open.
2. Fee refunds are locked with Finance. Collecting, voiding, receipts, late fees and fee reports stay open.
3. Promotion is open for new schools, because it is the only way to enrol an existing student in a later year.
4. Student Leaving is open for new schools, because without it a leaver cannot be recorded.

All seven codes are seeded and all seven are checked by the API, so Promotion and Student Leaving can be locked later by data alone:

```sql
UPDATE public.lut_features SET is_default = FALSE WHERE feature_code IN ('PROMOTION', 'STUDENT_LEAVING');
```

Schools that existed when script 38 ran hold their own permanent rows, so they stay open. Only schools registered after the script are locked by that statement (until the Super Admin unlocks them).

## Changes to earlier behaviour

| Previous | New | Reason | Impact |
|---|---|---|---|
| Every school had every module | Five modules are locked for newly registered schools | They are paid features | Existing schools keep everything (granted once by script 38) |
| The response envelope is `{status, statusCode, message, data}` | It may also carry `code` (only `FEATURE_LOCKED` today) | Clients must tell a locked feature from a role refusal | Additive; the field is left out when empty |

## Database (script 38, `Docs/smss-feature-lock-RUN-ME.sql`)

- `lut_features`: code, name, `is_default`.
- `tb_school_features`: school, feature, `enabled_until`. A row means unlocked.
- `tb_school_feature_audit`: every unlock and lock, with who and when. The one-time grant writes no audit rows.

Take a `pg_dump` first. Run the script **before** starting an API build that has the lock: that build reads these tables on every locked endpoint and on the School Admin dashboard. The first run grants all seven, permanently, to every school that exists then, except the platform school `SUAD0000001`. A second run prints `ALREADY MIGRATED: nothing changed`.

## API

- `[RequireFeature("CODE")]` on every endpoint of a feature. The school comes from the token. Refusal: HTTP 403, message "This feature is only available in the paid version.", `code: "FEATURE_LOCKED"`. Role checks are unchanged and still apply.
- Covered: the ten report-card controllers and the parent's exam schedule and report card actions; the five `api/SchoolFinance` controllers; the Inventory controllers; Promotion; StudentLeaving; SectionChanges; TransferCertificates.
- `GET /api/SchoolFeatures/my`: the open codes of the caller's school (any signed-in user of a school).
- `GET /api/superadmin/schools/{schoolId}/features`: all seven with state `DEFAULT`, `UNLOCKED`, `TRIAL` or `LOCKED`.
- `PUT /api/superadmin/schools/{schoolId}/features` `{featureCode, unlocked, enabledUntil?}`: Super Admin only. A trial date in the past is refused; a feature that is open to all schools cannot be locked for one.

Inside open endpoints, while the feature is locked:

- Finance: creating or updating an employee, or adding a driver, **refuses** a salary that is sent. A salary that is left out keeps the saved one; it is never cleared. The School Admin dashboard sends no expense, salary or net figures (`financeLocked: true`).
- Examinations: the Principal dashboard sends no published results; year copy leaves out the report schemes part.

## Screens

- **Staff** see a locked menu entry with a lock; clicking it shows the message. A typed URL opens `/feature-locked`. A Store Keeper with Inventory locked lands on that page (no redirect loop).
- **Students and parents** do not see locked entries, in the menu or in search, and a typed URL goes to their home page.
- Links, tabs, cards and fields that belong to a locked feature are hidden on open screens.
- The route list is in one place: `smss-web/src/app/core/config/features.ts`. If the web cannot read the school's list, screens stay as they are and the API still refuses.
- Mobile: the parent's Exams and Report cards tabs and the School Admin's expense and net cards are hidden.

## Adding or moving something

A new endpoint of a lockable feature needs `[RequireFeature]` (`FeatureLockTests` fails for a mapped controller without it). A new screen needs its route in `features.ts`.

## Known effects of a lock

- A payment that has an Active refund cannot be voided while Finance is locked, because the refund cannot be voided.
- The employee joining-date check can ask for a salary payment to be voided first, which is not possible while Finance is locked.
- Transfer Certificates need a leaving or promotion outcome. If Student Leaving and Promotion are both locked, only outcomes recorded earlier qualify.
- Examinations locked: students and parents also lose report cards that were already published, until it is unlocked.
- Mobile apps installed before this change do not know the lock: the parent's two tabs show the refusal message and the money cards read "Unavailable" until the app is updated.
