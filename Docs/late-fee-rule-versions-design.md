# Design: late-fee rule versions (3 Dec 2026, not built)

Today one rule per school is applied as it stands on the payment day (`school-level-fee-settings-trace.md`). Decided: each installment uses the rule version in force **on its due date**; a change adds a version from a date the admin picks (default today); old versions are kept; late-fee rows already charged never change.

## 1. Tables

`tb_school_late_fee_rule_versions` (append only: no update, no delete)

| Column | Notes |
|---|---|
| `version_id` | bigint identity |
| `school_id` | FK to schools |
| `effective_from` | date, installments due on or after it |
| `is_enabled` | switching the late fee off is also a version |
| `rule_type`, `amount`, `percent`, `grace_days`, `cap_per_due`, `tax_applies` | as in `tb_school_late_fee_rules`, same checks |
| `created_by`, `created_at` | who added it, when |

`tb_school_late_fee_rule_version_types` (`version_id`, `school_id`, `fee_type_id`): the fee types that attract a late fee under that version. Without this, ticking a fee type later would charge old installments (question 1).

`tb_fee_payment_late_fees` gains `rule_version_id` (nullable: older rows have none). Its rule columns already hold the figures per row.

Index `(school_id, effective_from, version_id)`. Not unique on the date: a correction on the same day is another version.

## 2. Which version applies

For an installment due on D: among the school's versions with `effective_from <= D`, take the latest `effective_from`; on a tie the highest `version_id`. No such version, a disabled one, or the fee type not in it: no late fee.

A version dated earlier than an existing later one only covers the gap up to that later one.

## 3. Payment and preview

`LateFeePreview` and `DecideLateFeeAsync` load the versions once and pick one **per due**; `LateFeeMath.Charge` is unchanged.

- Days late still run from the due date to the payment date; "already collected" still counts non-voided payments only.
- Grace, cap and the fee-type list come from the due's version.
- Late-fee tax applies only to the lines whose version says so, at the rate of the tax type chosen for the payment.
- The snapshot keeps the rule on each line, because one payment can use several. Old snapshots keep reading as they do. The receipt wording lists each distinct rule; receipts already taken are frozen by the receipt snapshot.
- Waiving works as today.

## 4. Turning the first version on, and backdating

Default effective date is today, so installments already overdue are **not** charged. They are charged only if the admin picks an earlier date.

Before saving a date in the past, the page asks to confirm, from a dry run: "N unpaid installments of M students, due between X and today, will become chargeable (about ₹T if paid today)." If an earlier date makes some installments cheaper or free, the message says that too.

## 5. Void, then pay again

The version depends on the due date, so paying again uses the same version as before, even if the rule was changed in between. The exception is a backdated version added in between that covers that due date: it applies, as it would to any unpaid installment. Days late are counted to the new payment date.

An installment whose due date is moved (due-day change on unpaid future installments) takes the version of its new date.

## 6. Settings page and API

- New field "Applies to installments due on or after", default today; past and future dates allowed.
- Saving adds a version (the button says "Save as new version"). Nothing changed means nothing is added.
- The form shows the version in force today; a note shows any future one.
- Version history, newest effective date first: from date, on/off, rule in words, fee types, tax, who and when. A version fully hidden by a later one with the same date is marked "replaced".
- API: the rule read returns the current version and the history; save takes `effectiveFrom`; a new dry-run endpoint serves the confirmation (golden role file changes; same roles as saving).
- The unsaved-changes warning stays.

## 7. Migration (`smss-late-fee-versions-RUN-ME.sql`, script 32)

One transaction, safe to re-run ("ALREADY MIGRATED").

- Creates the two tables and the column.
- Each existing rule row becomes version 1: `effective_from` = its `created_at` date in India time, with the fee types flagged now. A variable at the top of the file can set an explicit date instead.
- Verifies payments, late-fee rows and dues are unchanged.
- `tb_school_late_fee_rules` and `tb_fee_types.applies_late_fee` stay, unused by the new build, so a rollback is possible.
- Run before the new API build. Changes saved on the old build after the script has run are not carried over.

Effect to accept: an installment due **before** version 1's date, still unpaid, is chargeable today but will not be after migration. Earlier edits of the rule were never kept, so version 1 holds only the latest figures.

## 8. Tests

- Version choice: before the first, on the boundary date, between two, same-date tie, backdated before a later one, disabled version, fee type not in the version.
- Payment across two versions: amounts, tax on one line only, snapshot and receipt wording.
- A new version changes nothing stored; an old overdue installment is charged as before (replaces `CurrentBehaviour_...` in `SchoolLevelFeeSettingsTraceTests`).
- Partial payment then a new version; void then repay, with and without a backdated version.
- Dry-run figures equal what a payment then charges.
- Migration on a copy of the template: run twice, fingerprints, explicit date.
- Another school's versions and fee types are never read; roles.
- Web: default date, past-date confirmation, history list, unsaved warning.

## 9. Questions

1. Should the fee-type ticks be versioned with the rule (proposed: yes)?
2. Migration date: is the rule's creation date right, or should it reach back (for example to the current year's start) so that currently overdue installments stay chargeable?
3. A version entered by mistake with a future date: correct it by adding another version for the same date (proposed), or allow deleting one that has not taken effect?
4. May the effective date be arbitrarily far in the past, or no earlier than the oldest open year's start?
5. May the Accountant see the version history (proposed: yes, read only, as for the rule today)?
