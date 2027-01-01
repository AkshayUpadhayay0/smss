// The pure rules of fee setup, the same as smss-web's (unit-tested). The server is the authority for every one of them.
import type { ConcessionType, Frequency, LateImpact, LateRule, LateRuleRequest, LateRuleType, LateRuleValues, LineRequest, Removal } from '../../../api/adminFeeSetup';
import { formatFull } from '../../../lib/dates';
import { inr } from '../derive';

const money = /^\d+(\.\d{1,2})?$/;
export const CODE = /^[A-Za-z0-9_-]+$/;

export function concessionValueError(type: ConcessionType, text: string): string | null {
  const n = Number(text);
  if (!text.trim() || !Number.isFinite(n) || n <= 0) return 'Enter a value greater than 0';
  if (type === 'PERCENTAGE' && n > 100) return 'A percentage cannot be more than 100';
  if (n > 99_999_999.99) return 'Value is too large';
  return money.test(text.trim()) ? null : 'Use at most 2 decimal places';
}
export const concessionValue = (type: ConcessionType, value: number) => (type === 'PERCENTAGE' ? `${value}%` : inr(value));

export function rateError(text: string): string | null {
  const n = Number(text);
  if (!text.trim() || !Number.isFinite(n) || n < 0 || n > 100) return 'Rate must be between 0 and 100';
  return money.test(text.trim()) ? null : 'Use at most 2 decimal places';
}

// ---- late fee
export const LATE_LABELS: Record<LateRuleType, string> = { FLAT: 'Flat amount per late installment', PER_DAY: 'Amount per day late', PERCENT: 'Percent of the overdue amount' };
export interface LateForm { enabled: boolean; ruleType: LateRuleType | null; amount: string; percent: string; graceDays: string; capPerDue: string; taxApplies: boolean; feeTypeIds: number[]; effectiveFrom: string }
const num = (t: string) => (t.trim() === '' ? null : Number(t));
export const toLateForm = (r: LateRule): LateForm => ({
  enabled: r.enabled, ruleType: r.ruleType, amount: r.amount == null ? '' : String(r.amount), percent: r.percent == null ? '' : String(r.percent), graceDays: String(r.graceDays),
  capPerDue: r.capPerDue == null ? '' : String(r.capPerDue), taxApplies: r.taxApplies, feeTypeIds: r.feeTypes.filter((t) => t.appliesLateFee).map((t) => t.feeTypeId), effectiveFrom: r.today,
});
export function lateError(f: LateForm, today: string, earliest: string | null): string | null {
  const grace = num(f.graceDays);
  const cap = num(f.capPerDue);
  if (grace === null || !Number.isInteger(grace) || grace < 0 || grace > 365) return 'Grace days: enter a whole number from 0 to 365.';
  if (cap !== null && !(cap > 0)) return 'The maximum must be above 0 (leave it empty for no maximum).';
  if (!f.effectiveFrom) return 'Choose the date the rule applies from.';
  if (f.effectiveFrom < today && (earliest === null || f.effectiveFrom < earliest))
    return earliest === null ? 'A past date cannot be used: no open academic year started before today.' : `The date cannot be earlier than ${formatFull(earliest)}.`;
  if (!f.enabled) return null;
  if (!f.ruleType) return 'Choose how the late fee is worked out.';
  if (f.ruleType !== 'PERCENT' && !(Number(f.amount) > 0)) return 'Enter the late fee amount.';
  if (f.ruleType === 'PERCENT' && !(Number(f.percent) > 0 && Number(f.percent) <= 100)) return 'Enter a percentage above 0 and up to 100.';
  return f.feeTypeIds.length ? null : 'Choose at least one fee type the late fee applies to.';
}
export const toLateRequest = (f: LateForm): LateRuleRequest => ({
  enabled: f.enabled, ruleType: f.ruleType, amount: f.ruleType === 'PERCENT' ? null : num(f.amount), percent: f.ruleType === 'PERCENT' ? num(f.percent) : null,
  graceDays: Number(f.graceDays), capPerDue: num(f.capPerDue), taxApplies: f.taxApplies, feeTypeIds: f.feeTypeIds, effectiveFrom: f.effectiveFrom,
});
export function lateWords(v: LateRuleValues): string {
  if (!v.enabled || !v.ruleType) return 'Late fee off';
  const core = v.ruleType === 'FLAT' ? `${inr(v.amount ?? 0)} per late installment` : v.ruleType === 'PER_DAY' ? `${inr(v.amount ?? 0)} per day late` : `${v.percent}% of the amount paid`;
  return core + (v.graceDays > 0 ? `, ${v.graceDays} grace days` : '') + (v.capPerDue != null ? `, at most ${inr(v.capPerDue)}` : '') + (v.taxApplies ? ', tax applies' : '');
}
export function impactMessage(i: LateImpact): string {
  const n = (c: number) => `${c} installment${c === 1 ? '' : 's'}`;
  const parts = [
    i.newlyChargeableCount > 0
      ? `${n(i.newlyChargeableCount)} of ${i.newlyChargeableStudents} student(s) already overdue will become chargeable: ${inr(i.newlyChargeableTotal)} in late fees if paid today (before tax).`
      : 'No overdue installment without a late fee will become chargeable.',
    i.changedCount > 0 ? `${n(i.changedCount)} already chargeable will change by ${i.changedDifference < 0 ? '-' : '+'}${inr(Math.abs(i.changedDifference))} in all.` : '',
    i.noLongerCount > 0 ? `${n(i.noLongerCount)} will no longer be charged (${inr(i.noLongerTotal)}).` : '',
    'Late fees already charged do not change.',
  ];
  return `From ${formatFull(i.effectiveFrom)}: ${parts.filter(Boolean).join(' ')}`;
}

// ---- fee structures
export interface LineForm { key: number; feeTypeId: number | null; frequencyId: number | null; amount: string; dueDay: string; effectiveFrom: string }
const RECURRING = ['MONTHLY', 'QUARTERLY', 'HALF_YEARLY'];
export const isRecurring = (frequencies: Frequency[], id: number | null) => RECURRING.includes(frequencies.find((f) => f.frequencyId === id)?.frequencyCode ?? '');

export function lineError(l: LineForm, frequencies: Frequency[], year: { start: string; end: string }): string | null {
  if (l.feeTypeId === null) return 'Choose the fee type.';
  if (l.frequencyId === null) return 'Choose the frequency.';
  const day = Number(l.dueDay);
  if (isRecurring(frequencies, l.frequencyId) && !(Number.isInteger(day) && day >= 1 && day <= 31)) return 'Enter a due day from 1 to 31.';
  if (!money.test(l.amount.trim()) || Number(l.amount) > 9_999_999_999.99) return 'Enter an amount of 0 or more, with at most 2 decimals.';
  if (!l.effectiveFrom) return 'Choose the date it starts.';
  return l.effectiveFrom < year.start || l.effectiveFrom > year.end ? 'The start date must be inside the academic year.' : null;
}
export const toLineRequest = (l: LineForm, frequencies: Frequency[]): LineRequest => ({
  feeTypeId: l.feeTypeId!, frequencyId: l.frequencyId!, amount: Number(l.amount), dueDay: isRecurring(frequencies, l.frequencyId) ? Number(l.dueDay) : null, effectiveFrom: l.effectiveFrom,
});
/** A new line starts with the year, or today when students already pay by this structure. */
export const defaultStart = (year: { start: string; end: string }, today: string, hasStudents: boolean) => (hasStudents && today >= year.start && today <= year.end ? today : year.start);
/** Amounts of different frequencies are never added together. */
export function totalsByFrequency(lines: LineForm[], frequencies: Frequency[]): { name: string; total: number }[] {
  return frequencies
    .map((f) => ({ name: f.frequencyName, amounts: lines.filter((l) => l.frequencyId === f.frequencyId && l.amount.trim() !== '' && Number.isFinite(Number(l.amount))) }))
    .filter((f) => f.amounts.length)
    .map((f) => ({ name: f.name, total: Math.round(f.amounts.reduce((n, l) => n + Number(l.amount) * 100, 0)) / 100 }));
}
export function removalMessage(c: Removal): string {
  if (c.kind !== 'LINE_REMOVAL') return `This removes ${c.duesCount} unpaid due(s) worth ${inr(c.totalAmount)} dated before the new date. Payments already made are never touched.`;
  const per = (c.lines ?? [])
    .map((l) => `${l.feeTypeName}: ${l.pastCount + l.futureCount} unpaid due(s) worth ${inr(l.pastAmount + l.futureAmount)} (${l.pastCount} past, ${l.futureCount} future)`)
    .join('. ');
  const off = c.itemsDeactivated ?? 0;
  return `${per}. ${off > 0 ? `${off} student fee item(s) already have payments: they are kept but switched off. ` : ''}Dues with a payment are never touched. This is recorded in the removal log.`;
}
