# Trace: school-level fee settings against older years and paid money (3 Dec 2026)

Decision 5 of `year-scoped-masters-design.md`: the transport area fee and the late-fee rule stay school-level. Question: can a change to either alter dues, fee items, late-fee rows or payments already generated for older years, or already paid?

Read-only trace. No behaviour was changed by the trace itself. **Update, same day:** the late-fee part is now built as rule versions (`late-fee-rule-versions-design.md`): an installment is charged under the version in force on its due date, so the "Altered by a change" list below describes the old behaviour. Tests: `smss-api-tests/SchoolLevelFeeSettingsTraceTests.cs`.

## Transport area fee: no

- `tb_transport_areas.transport_fee` is written by `TransportAreaService.Apply` and read back only into the area's own DTO (`TransportAreaService.ToDto`). No other C# code reads the column.
- The web shows and edits it only on the area list and the area form.
- No SQL function or trigger in the `Docs` scripts or dump uses it.
- Assigning a student to transport does not create a fee item or a due, so the area fee is a reference figure; transport money comes from fee structures and fee items like any other fee type.
- Test: `ChangingATransportAreaFee_TouchesNoFeeItemDueStructureOrPayment`.

If transport billing is ever built from the area fee, the amount must be copied onto the fee item at assignment time.

## Late-fee rule: stored rows no, amount still to be paid yes

The rule (`tb_school_late_fee_rules`, one row per school) and the fee types' `applies_late_fee` flag are used to work out a charge in two places only: `LateFeeService.PreviewAsync` and `FeePaymentService.DecideLateFeeAsync`.

**Not altered by a change** (test `ChangingTheLateFeeRule_LeavesEveryStoredRowAndEveryEarlierReceiptAsItWas`):

- Fee items, dues, fee structures, payments, allocations and late-fee rows. Saving the rule writes only the rule row and the flags (`LateFeeRepository.SaveRuleAsync`, `SetFlagsAsync`).
- Earlier receipts. The amounts come from `tb_fee_payments` and `tb_fee_payment_late_fees`, the rule wording from `late_fee_rule_snapshot` (`PaymentLateFee.Build`).
- Late-fee reports and dashboard totals, which add up the stored rows (`LateFeeReportRepository`).
- Dues lists, the student's own fee view and fee reminders: none of them includes a late fee.

**Altered by a change** (test `CurrentBehaviour_AnUnpaidOldInstallmentIsChargedUnderTheRuleInForceOnTheDayItIsPaid`):

A late fee is not stored on a due. It is worked out when the money is paid, from the rule as it is that day, and no code looks at the installment's year. So for an installment that is overdue and not fully paid, including one from an older or closed year:

1. Changing the type, amount, percent, grace days, cap or tax setting changes what the next payment is charged.
2. Turning the rule on, or flagging another fee type, charges installments that were due before the change; days late are counted from the original due date (a per-day rule can be large).
3. Turning it off removes a charge that would have applied.
4. On a part-paid installment, raising a flat fee charges the difference with the next payment (`LateFeeMath.Charge` subtracts what was already collected).
5. Voiding a payment makes the installment unpaid again, so paying it again uses today's rule, not the one on the voided receipt.

A fully paid installment has nothing outstanding and is never charged again.

## Smallest fix (proposed, not built)

First decide whether "dues already generated" includes the late fee not yet charged. If the late fee is meant to be the school's policy on the day of payment, nothing needs fixing.

If it must be frozen:

- Add a nullable `late_fee_terms jsonb` to `tb_student_fee_dues`, filled when the due is generated (rule type, amount, percent, grace days, cap, tax setting, and whether the fee type was flagged; "no late fee" is stored as such).
- `PreviewAsync` and `DecideLateFeeAsync` use the due's own terms instead of the current rule.
- One-time backfill of existing dues with the rule in force on the day the script runs (earlier rules were never kept, so they cannot be recovered).
- Consequence to accept: a rule change then affects only installments generated afterwards.

A narrower alternative is to store the terms on the academic year when it is closed. It is less work but does not protect an older year that is still open.
