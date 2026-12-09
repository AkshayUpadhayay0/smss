# Design: billing the transport fee when an area is assigned to a student (9 Dec 2026)

**Status: DESIGN ONLY. Nothing here is built. No script was run, no database was touched (real or scratch), nothing is pushed.** Written from a read-only trace of the code on branch `05_Dec`. Decisions in section 9 are waiting for the owner.

**The gap (found in testing):** the fee typed on the Areas page is not charged to anyone. Assigning an area creates a `tb_student_transport` row and nothing else. `school-level-fee-settings-trace.md` said the same ("a reference figure") and noted that if billing is ever built the amount must be copied onto the fee item at assignment time. This design does that.

---

## 1. How it works today

### 1.1 Storage

| Table | What it holds | Fee related? |
|---|---|---|
| `tb_transport_areas` | `area_id`, `school_id`, `area_name`, `distance_km`, **`transport_fee numeric(10,2)`**, `remarks`, `status_id`. Unique active name per school. | The amount only. **No frequency, no due day, no fee type link** ("no frequency column by decision" in `smss-transport.sql`). The Areas form help text says "How often it is charged follows your school's Transport fee type", but a fee type has no frequency (frequency lives on fee *structure lines*), so nothing implements that sentence. |
| `tb_vehicles`, `tb_drivers`, `tb_driver_areas` | Vehicles, drivers (a driver is an employee since script 35), and which areas a driver covers (with approximate pickup / drop times). | No. A student is **not** tied to a vehicle or driver, only to an area; the student's "Where is my bus" finds buses through `tb_driver_areas`. |
| `tb_student_transport` (`smss-student-transport.sql`) | One row per **student and academic year** (`uq_tb_student_transport_student_year`): `area_id`, `status_id` Active / Inactive. Removing sets Inactive; assigning again reactivates **the same row**. | No. The script header lists "a nullable `fee_item_id`" as a possible later addition. No start date, no end date, no history of earlier areas. |

### 1.2 Who creates, changes or ends an assignment

| Action | Code | Notes |
|---|---|---|
| Assign / change area | `StudentTransportService.AssignAsync` (`PUT api/StudentTransport/{studentId}`), from the student profile's **Transport card** (`student-transport-card.component.ts`) | School Admin only (`CanConfigureTransport`). Changing = the same call with another area; the row's `area_id` is overwritten, so **the earlier area is lost**. Only an Active area can be chosen. |
| Stop transport | `RemoveAsync`, same card | Sets the row Inactive. |
| Promotion carry-forward | `PromotionService` (option `CarryTransport`, off by default) -> `PromotionRepository.CopyTransportAsync`, a raw `INSERT ... ON CONFLICT DO NOTHING` into the **target year** | Skips when the student already has a transport row in the target year, or the area is inactive. Promotion's undo/correction refuses while the target year has a transport row ("remove that first"). |
| Student import (Excel) | none | The import neither reads nor writes transport. |
| Admission, section change, leaving | none | Section change keeps transport as is; leaving does not touch it. |

Finding: `StudentTransportService` has **no closed-year check** (assign / change / remove work on a closed year, because `ResolveYearAsync` only checks that the year exists). Billing makes this matter (see 5.5).

### 1.3 How fees are generated today (what we must plug into)

- `tb_student_fee_items`: one row per student, year and **fee type** (`uq_tb_student_fee_items_student_year_type`), with `frequency_id`, `installment_plan`, `base_amount`, `concession_amount`, `net_amount`, `is_applicable`, `isactive`.
- `tb_student_fee_dues`: the installments (`due_date`, `amount_due`, cached `amount_paid`, `source` AUTO / BACKDATED). Status is computed, never stored.
- **`StudentFeeBillingService.SyncAsync(school, student, year, ...)` is the one generator.** It is called from admission, the student's Fees tab, structure edits, promotion, the repair tool and the import. It is driven **only by the lines of the student's class fee structure** (`GetSourceLinesAsync`): step 1 makes or updates one item per line, step 2 **drops any item whose fee head is not in the structure** (unpaid dues removed; if money was paid the item is set inactive and only the unpaid dues go), step 3 spreads concessions, step 4 `RegenerateDues`.
- `RegenerateDues` rules we reuse unchanged: the schedule is `FeeSchedule.FullSchedule` (cycle amount, frequency, due day, plan); a student's first dues are `FeeSchedule.Owed` (installments due **on or after** the start; if none is left in the year, one installment dated at the start); the start is the later of the line's `effective_from` and the student's start and **never before today** unless an explicit, confirmed, logged back-dating; a due with a payment, or due today or earlier, is **never touched**; only unpaid **future** dues are replaced; a single charge is never billed twice.
- Everything downstream reads items and dues generically: payments and allocations (`tb_fee_payment_allocations` hang on dues), receipts, void, refunds (script 36), late fee versions (per fee type), concessions, the promotion and leaving dues block, fee reminders, the student's own fee view, reports and dashboards.

**Consequence for any design:** a Transport item that exists only as an item, with no line in a structure, would be **deleted by the very next sync** (step 2). Whatever we build must teach `SyncAsync` about transport. That is the main piece of work, and the main risk.

---

## 2. Proposed model, and the honest comparison

### 2.1 Recommended: the assignment becomes a per-student fee item of a "Transport" fee type (Option A)

- A per-school **Transport fee type** (`tb_fee_types`, optional, system-owned; section 3).
- An Active `tb_student_transport` row (for the year) gives `SyncAsync` one extra, **synthetic source line**: fee type = Transport, amount = the amount **stored on the assignment** (not read live from the area), frequency / due day = the school's transport billing setting, effective from = the assignment's start date. Everything after that is the existing code: item, concession step, `RegenerateDues`.
- The item is marked `source = 'TRANSPORT'` so that step 2 never drops it and a structure line can never claim it.
- Assign / change / stop / area-fee-change only edit the assignment and call `SyncAsync`. Payments, receipts, late fees, refunds, void, promotion block, reminders, reports need **no change**, because they already work on items and dues.

### 2.2 Alternative: a separate transport billing table (Option B)

`tb_student_transport_charges` (student, year, month, amount, paid...) with its own payment links.

| | A: fee item + dues | B: separate table |
|---|---|---|
| Payment, allocation, receipt, void, refund | Already work | Need a parallel path or a change in every one of them. Allocations point at `tb_student_fee_dues`, so either a second allocation table or a polymorphic key. |
| Late fee, concessions | Work (per fee type) | Re-implemented |
| Dues block on promotion / leaving, reminders, "my fees", dashboards, ledger | Work | Each must be taught the second source, and any one forgotten means money that silently does not show |
| Reports | Transport appears as a fee type everywhere | Separate totals; the "total collected / outstanding" figures would not add up unless every report is changed |
| Isolation from the class structure code | Weaker: `SyncAsync` gains a second source of lines | Strong |
| Risk | One well-tested change inside the generator; a bug there touches **every** student's fees | Many small changes; the failure mode is "transport money missing from a total" |
| Rework later (e.g. mid-year changes, refunds) | Uses what exists | Rebuilds it |

**Recommendation: A.** It follows the house rule (no copied tables; the cash book and ledger already read items and dues; script 36 refunds attach to payments). The honest cost is that the generator is shared, so stage 2 (section 9) has to prove, with tests, that **students without transport get byte-identical dues**.

---

## 3. The "Transport" fee type

- **Where it comes from.** One row per school in `tb_fee_types`, `fee_type_code = 'TRANSPORT'`, name "Transport Fee", `is_optional = true`. Created (a) by school registration (like the finance categories of script 34), (b) by script 37 for every existing school (adopting an existing type named / coded Transport if there is exactly one, see 7), (c) as a safety net, get-or-create on the first assignment, so no school can ever end up unable to bill.
- **Protected.** New nullable column `tb_fee_types.system_key varchar(20)` with a partial unique index `(school_id, system_key) WHERE system_key IS NOT NULL`. For a row with `system_key = 'TRANSPORT'`: code and optional flag cannot be edited, it cannot be deactivated while any Active assignment exists in a year that is not closed (the message names the count), and there is no delete (the fee type screen has none anyway). The **name** stays editable (a school may want "Bus Fee"); reports and receipts use the name.
- **How it differs from a class fee line.** A class line is: amount by class, charged to every student of that class (or opted into at admission if optional), frequency and due day set on the line. The transport line is: amount **by area**, only for students with an assignment, frequency and due day from the school's transport setting (section 4), start from the assignment date, and **not editable per student on the Fees tab** (`UpdateItemAsync` refuses a Transport item: "Change this on the Transport card").
- **May the class structure also contain a Transport line? No.** The fee-structure editor and `FeeStructureService` refuse the system Transport type (server-side; the editor's fee head picker hides it). This makes the transport amount single-sourced.
- **Double-charge prevention, three layers.**
  1. The existing unique `(student_id, academic_year_id, fee_type_id)` on items: a second Transport item for one student and year is impossible.
  2. `SyncAsync` step 1 skips structure lines of the system type (so an old structure line can never create or overwrite the item); step 2 skips items with `source = 'TRANSPORT'`.
  3. The optional-fee list at admission (the "include Transport" checkbox) excludes the system type, so nobody can opt in there.
  Existing data that already has a Transport structure line or item is handled by script 37's report and the rule in 7.3 (never silently).
- **Concessions.** A concession aimed at the Transport type works as for any type. A concession with **no** fee type ("all fees") today spreads over every applicable item and would discount transport too. Recommendation: exclude the system type from "all fees" concessions (transport is priced per route and opt-in; a scholarship should not accidentally halve the bus fee). Decision needed (Q6). Free transport for a student = a 100% concession targeted to the Transport type, using the existing concession screen, with its audit and reasons. **No separate per-student amount override field.**

---

## 4. Frequency, months, due day, start, amounts

### 4.1 Where the frequency comes from

The area has no frequency. Options: (a) a column on each area, (b) a school-level transport billing setting, (c) fixed monthly. **Recommendation: (b).** Schools bill transport on one cycle (nearly always monthly), and per-area frequencies invite confusion on a student who changes area. New table `tb_transport_billing_settings` (`school_id` PK, `frequency_id` from `lut_fee_frequency` by code, `due_day`, `installment_plan` NONE by default), edited on the Areas page header by the School Admin, default **Monthly, due day 10** (Q2, Q3). Until saved for a school, the defaults apply, so billing works on day one. The area amount means **amount per cycle**, which is exactly how class lines are defined ("Monthly 600 = 600 every month"), and the Areas form wording becomes "Fee per month" (follows the setting).

### 4.2 Months billed

Version 1 reuses `FeeSchedule.FullSchedule`: a monthly fee has 12 cycles from the month the academic year starts. Schools that do not run buses in the vacation months (for example May and June) would be over-billed. **Not in version 1**; a "months not billed" setting is a clean later addition because it only filters the schedule list (Q2). Until then a school that wants it can give a concession or choose Quarterly / Half-Yearly.

### 4.3 Start date (mid-year)

- The assignment gets `start_date` (default today, editable to a date inside the year). New columns on `tb_student_transport`: `start_date`, `end_date` (null while running), `fee_amount` (the locked per-cycle amount).
- Dues come from `FeeSchedule.Owed(full, start, single)`: installments due **on or after** the start; the existing "never before today" rule applies, so a student assigned on the 20th with a due day of 10 starts next month. No back-dating in version 1 (the confirmed, logged back-dating of the fee module is the only way to bill earlier months, and it is a separate decision; Q4). The assign dialog shows the exact dues before saving.
- Start in a **future** year: the assignment is for that year; dues start from that year's start. Carried-forward assignments start at the target year's start (or the first due on or after the promotion date, whichever the existing sync gives).

### 4.4 Amount per student, locked amounts

- `fee_amount` on the assignment is copied from the area when the student is assigned or moved. The synthetic line's amount is **that stored value**, never a live read of the area. This matters: `SyncAsync` rewrites `item.BaseAmount` from its line on every run ("the structure may have been edited"), so a live read would silently reprice every transport student on any unrelated sync (a concession change, a promotion). With the stored value, an area-fee edit changes nothing unless the admin applies it (section 6).
- Dues are locked per row once generated (`amount_due`), and a paid or already-due row is never rewritten by the existing rules.
- Per-student difference = a concession (3). No override column.
- A **zero-fee area** is allowed: the assignment is saved, the item has net 0, and no dues are created (existing behaviour: `NetAmount <= 0` creates none).

---

## 5. Lifecycle

All of these run as: edit `tb_student_transport` (+ a history row) and call `SyncAsync` for the year **in one database transaction**. If billing fails the assignment fails too, with a clear message (unlike admission, where fee assignment is a convenience after the student exists; here the fee is the point).

### 5.1 Assign

Row created (or the Inactive row reactivated, same row), `fee_amount` = area fee, `start_date` chosen, item created with `source = 'TRANSPORT'`, dues generated. The dialog previews "N installments of Rs X from DD Mon, total Rs T".

### 5.2 Change area (in the same year)

- Only the **change date** (default today) onwards changes: `fee_amount` becomes the new area's fee, and the unpaid, not-yet-due dues are re-priced by the existing `RegenerateDues`. Paid dues stay. Dues already due (today or earlier) stay at the old amount, even if unpaid.
- **Where this differs from your wording:** you wrote "unpaid dues of the old area removed". The generator's established rule is that a due that is already **past** is never deleted, because the student used the service and the money is owed. So "removed" applies to unpaid **future** dues, which are re-priced for the new area. If you want unpaid past dues of the old area cancelled too, that needs the same explicit, reasoned, logged flow as the existing fee-line removal log, not an automatic effect of a click (Q5).
- Part-paid future due: kept as is (a payment is never touched).
- History row written (old area, new area, old and new amount, change date, user). The assignment row keeps only the current area; the history table keeps the past ones (this fixes today's "earlier area is lost").

### 5.3 Stop transport

`status = Inactive`, `end_date` = chosen date (default today), item `is_applicable = false`, so `RegenerateDues` removes unpaid **future** dues and keeps everything else. Assign again later in the year: the same rows are reactivated; months already billed are skipped (the generator's slot rule), so no month is billed twice.

### 5.4 What happens to money already taken

- **Paid dues stay**, receipts and allocations are untouched. There is no automatic refund.
- If dues **after** the stop / change date were already paid (advance payment), the confirmation dialog says so ("Rs X already paid for months after DD Mon; record a refund from the fee payments screen if it is to be returned"). Refunds remain what script 36 made them: School Admin only, linked to a payment, never above the payment total.
- **Late fees:** nothing is stored on a due; the late fee version in force on the due date applies, and only to fee types flagged in the version. The new Transport type is in **no** earlier version, so it attracts no late fee until the school adds it in a new version. Stated in the UI help, tested.
- A payment with an Active refund still cannot be voided (unchanged).

### 5.5 Closed year, promotion, leaving

- **Closed year:** assign, change, stop and fee-change refuse a closed year (409, `ClosedYear.Message`, as `AcademicSetupService` does). This also closes the existing gap noted in 1.2. To verify in stage 2: what `SyncAsync` does for a closed year today, and make the refusal the same.
- **Promotion with "Carry transport assignment":** `CopyTransportAsync` is replaced by the new assign path (same transaction per student): the row is created in the target year with the **current** area fee as `fee_amount`, and a sync runs for the target year. The preview already shows the area per student; it will also show the fee. Skips stay as today (area inactive, target row exists). Zero-fee: assigned, no dues.
- **Promotion without carry:** nothing is created. Source-year transport dues stay on the source year and are part of the existing dues block, so unpaid transport dues block promotion exactly like tuition does (with the same override-with-reason).
- **Promotion undo / correction:** the existing blocker ("assigned to transport in the target year: remove that first") stays; removing then stops billing, and the correction still refuses if any target-year due has a payment.
- **Student leaving:** the leaving screen already blocks on unpaid dues due on or before the leaving date, and now counts transport dues for free. Not-yet-due dues of **all** fee types stay today after a student leaves. Recommendation: keep that behaviour for transport (consistency, no special case) and decide separately whether leaving should stop all future dues (Q10).

---

## 6. Changing an area's fee

Recommendation (as you proposed): apply only to dues **not yet paid and not yet due**; never to past dues; always **preview, then confirm**.

- On saving a changed fee on the Areas page the API (`POST api/TransportAreas/{id}/fee-change/preview`, then `.../apply`; POST by project convention) returns a preview: students affected (Active assignments in non-closed years), installments affected, old total, new total, difference, and the date of the first affected due.
- Choices in the dialog: **"New assignments only"** (default for safety: stores the fee on the area, touches nothing) or **"Also apply to dues not yet due"** (sets `fee_amount` on the affected assignments and syncs each student; one student failing is logged and reported, the others continue, as `SyncStructureAsync` does).
- Never changed: paid or part-paid dues, dues due today or earlier, assignments in closed years.
- Audit: `tb_transport_area_fee_changes` (area, old, new, mode, students, dues, user, time).
- **Locking** is the stored `fee_amount` (4.4): an area edit alone cannot change a bill.
- The area's `transport_fee` column stays the "price list". Renaming it is not needed.

---

## 7. Migration and the script

**Next free script number: 37** (33 and 34 finance, 35 drivers as employees, 36 refunds). File: `Docs/smss-transport-billing-RUN-ME.sql`, idempotent, one transaction, same house style as `smss-fee-effective-from-RUN-ME.sql`: prints `current_database()` first, takes a backup note, checks prerequisites (scripts 35 and 36, tables present), and ends with verification that **raises and rolls everything back** if any count of items, dues, payments, allocations, receipts or refunds changed. It creates **no due and no item**.

1. `tb_fee_types.system_key` + partial unique index.
2. Per school: adopt (set `system_key`, `is_optional = true`) the one fee type whose code is `TRANSPORT` (else the one named "Transport", case-insensitive); more than one candidate = print a WARNING listing them and **create nothing for that school** until the owner picks; none = create "Transport Fee".
3. `tb_student_transport`: add `start_date` (backfill: the year's start date), `end_date`, `fee_amount` (backfill: the area's current fee), `changed_by`.
4. `tb_student_fee_items.source varchar(12) NOT NULL DEFAULT 'STRUCTURE'` with a CHECK (`STRUCTURE`, `TRANSPORT`).
5. `tb_transport_billing_settings`, `tb_student_transport_history`, `tb_transport_area_fee_changes`.
6. **Dry-run report (read-only SELECTs, printed as NOTICEs):** (a) structure lines using the adopted Transport type; (b) students who already have an item of that type, with dues and payments; (c) Active assignments with an inactive area, a zero fee or a closed year; (d) assignments that would be billed and the total.

### 7.1 Students already assigned

The real database holds test data only, but the rule is the same for any school: **the script never bills anyone.** After deploy, a School Admin action "Start billing for existing transport assignments" (per school, with a dry-run preview of every student, installment and total, then a confirm) creates the items and dues through the same `SyncAsync` path. It is idempotent (running it again changes nothing) and refuses closed years. This avoids a surprise bill appearing on every parent's fee view on the day of a deploy.

### 7.2 Scratch only

All of this is to be proven on the scratch mirror first, as for the earlier scripts; the real database only after the owner's word and a `pg_dump`.

### 7.3 Existing Transport lines in class structures

Not deleted and not converted automatically. Report (6a/6b). Rule at assign time: if the student already has a `STRUCTURE` item of the Transport type with any due, the assignment is refused (409 naming the student) until the school removes that line through the existing, logged fee-line removal. Because the structure editor refuses the type from now on, this can only be old data.

---

## 8. Screens and roles

| Screen | Change |
|---|---|
| **Areas page / area form** | Fee column and form say "Fee per month" (from the setting); help text rewritten ("charged to each student assigned to this area"); a **Transport billing** panel (frequency, due day); fee edit opens the preview / confirm dialog (6); a "students assigned" count per area (to be added to the list if it is not there). |
| **Student Transport card** | Assign / change / stop dialogs get a date and a **preview of the dues** (count, amounts, first date, total; for change / stop also "dues kept / removed / already paid for later months"). Shows the current fee and the item status. |
| **Student Fees tab** | The Transport item appears like any fee, labelled "Transport Fee - {area}", with no "applicable" switch and a link "Change on the Transport card". Payments, receipts, concessions work as usual. |
| **Fee types page** | The Transport type shows a "System" badge; code and optional flag disabled; deactivate refused with the reason. |
| **Fee structure editor / admission optional fees** | The Transport type is not offered. |
| **Fee concessions** | A note on the concession form that "all fees" excludes transport (if Q6 = exclude). |
| **Promotion** | The carry preview shows area and fee; the result counts carried and skipped as today. |
| **Reports, dashboards, cash book, fee reminders, receipts** | No code change: Transport is a fee type, so collections, outstanding, ledger and reminders include it. A "Transport dues by area" report is optional and later. |
| **Student / guardian fee views** | The item shows as "Transport Fee". They must **not** gain the driver, vehicle or area details beyond the area name; `MyBusDto` stays exactly as it is (the field-exposure test pins it). |

**Roles** (as the code stands today, no new role): assign / change / stop, area fee change, billing setting, "start billing for existing": **School Admin only** (`CanConfigureTransport`). The Accountant collects transport money like any fee (existing fee rules) and sees the item and amounts in the Fees tab, but cannot assign or change areas (it would let them alter what a student owes). The Principal keeps read access to the assignment; amounts for the Principal follow the existing fee-visibility rule (Q13). Student and guardian see their own item only. A Driver sees nothing of this.

---

## 9. Staged build plan, with tests

Each stage: scratch mirror first, committed separately, one stop for the owner's word before the next.

**T1. Script 37 + entities + the system fee type, no behaviour change.** Registration creates the type. Fee type service protects it; fee structure service and admission refuse it. Tests: script idempotent (run twice, same counts), the verification block, protection rules (rename of code refused, deactivate with Active assignments refused), registration creates exactly one, structure editor refuses.

**T2. Core billing in `SyncAsync` + assign / change / stop with history.** Synthetic source line, `source = 'TRANSPORT'`, the locked `fee_amount`, the transaction around assign + sync, closed-year refusal, Fees-tab item locked. Tests (the important ones): a student **without** transport gets the same items and dues as before (golden comparison over a mixed class); assign mid-year and mid-month (on-or-after rule); a student with no fee structure is still billed transport; change area keeps paid and already-due dues and re-prices future ones; stop and re-assign does not double-bill a month; concession targeting Transport; "all fees" concession excluded (per Q6); the next unrelated sync does **not** reprice (the lock); two syncs in a row are a no-op; unique constraint backstop; part-paid due untouched; closed year refused; another school's area / student is a 404; roles (golden role file). **`SchoolLevelFeeSettingsTraceTests.ChangingATransportAreaFee_TouchesNoFeeItemDueStructureOrPayment`** pins today's behaviour; it stays true only for "new assignments only" and with no assignments, so it will be rewritten, deliberately, in this stage.

**T3. Area fee change: preview, apply, audit.** Tests: counts and totals of the preview equal what apply changes; paid, due-today and past dues untouched; closed-year students excluded; "new assignments only" changes nothing existing; one student failing does not stop the rest.

**T4. Promotion carry-forward, leaving, billing setting (frequency / due day).** Tests: carried student gets target-year item and dues; carry with inactive area skips as before; dues block counts transport; undo refused with paid transport dues; quarterly setting produces quarterly dues; due-day 31 in February.

**T5. Web.** Areas page, Transport card dialogs with previews, Fees tab, fee types badge, promotion preview, help texts. Component specs for each.

**T6. Existing-assignment billing action, docs, deploy-order and checklist entries, CLAUDE.md summary.** Tests: dry-run equals result; idempotent; no change to any student without an assignment.

### Questions for you, each with my recommendation

| # | Question | Recommendation |
|---|---|---|
| Q1 | Model: fee item + dues through the existing generator (A) or a separate transport table (B)? | **A** (2.2) |
| Q2 | Frequency: one school-level setting (default Monthly), or per area? Bill all 12 months, or allow "months not billed"? | School-level setting; 12 months now, "months not billed" only if a school asks |
| Q3 | Default due day for transport? | The 10th, editable per school |
| Q4 | A student assigned after the due day: skip this month (existing rule) or charge it, back-dated? | Follow the existing rule (next due onward); back-dating stays the explicit fee-module tool |
| Q5 | Change / stop: keep **unpaid past-due** dues of the old area, or cancel them? | Keep (never auto-delete a past due); cancelling is a separate reasoned action if wanted |
| Q6 | Should a concession with no fee type ("all fees") also discount transport? | No: only a concession aimed at the Transport type |
| Q7 | Class structure containing a Transport line: refuse the type there? Existing lines? | Refuse from now on; report existing ones, remove them by hand (7.3) |
| Q8 | Area fee change: default "new assignments only" or "also apply to dues not yet due"? | Dialog with both; default **new assignments only**, applying to unpaid future dues is one tick with the preview |
| Q9 | Stop with money paid for later months: automatic refund, or prompt only? | Prompt only; refunds stay the manual, School Admin, logged action |
| Q10 | Student leaves: stop transport (and future unpaid transport dues) automatically? | Not in this build; consistent with how other fees behave today; decide it for all fees together |
| Q11 | Existing assignments: bill automatically at deploy, or only after a School Admin runs a previewed action? | The previewed action (7.1) |
| Q12 | Zero-fee area: allow assigning? | Yes, no dues |
| Q13 | Does the Principal see transport amounts per student? | Same as for other fees today (totals only in reports; the Fees tab as now) |
| Q14 | Assignment and billing failing together (all-or-nothing), or assignment saved with a warning? | All-or-nothing (the bill is the point) |
| Q15 | Name of the type: "Transport Fee" fixed, or let the school rename? | Name editable, code and flags locked |

**Waiting for your word before any build.** If you answer only Q1 to Q3 and Q6, I can start T1 and T2 with the recommendations above for the rest.
