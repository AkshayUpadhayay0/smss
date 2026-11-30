import { LateFeeRuleType } from '../models/late-fee.model';

/**
 * A mirror of the server's LateFeeMath.Charge (smss-api-service-layer/helper/LateFeeMath.cs), used ONLY to show an example on the Late fee settings page. The server still works every real
 * late fee out itself. The same cases (late-fee-cases.ts) run through this function here and through the C# one in LateFeeMathWebMirrorTests, so the two cannot drift apart unnoticed.
 *
 *  - Late days = calendar days after the due date; only the days BEYOND the grace days are counted.
 *  - FLAT and PER_DAY: the total as of the payment date (FLAT: the amount; PER_DAY: the amount times the days beyond grace), capped per installment, minus what was already collected on it.
 *  - PERCENT: a percentage of the amount paid against the installment in this payment; the cap per installment still limits what it can ever collect.
 *  - Amounts are rounded to 2 decimals, half away from zero.
 */
export interface LateFeeRuleValues {
  type: LateFeeRuleType;
  amount: number | null;
  percent: number | null;
  graceDays: number;
  capPerDue: number | null;
}

export interface LateFeeCharge {
  daysLate: number;
  daysCharged: number;
  baseAmount: number;
  computedTotal: number;
  alreadyCollected: number;
  amount: number;
}

/** Rounds to 2 decimals, half away from zero (values here are never negative). Goes through the decimal text so 1.005 gives 1.01, as the server's decimal arithmetic does. */
export function round2(v: number): number {
  return Number(`${Math.round(Number(`${v}e2`))}e-2`);
}

export function daysBeyondGrace(daysLate: number, graceDays: number): number {
  return Math.max(0, daysLate - Math.max(0, graceDays));
}

/** The charge on one installment that is `daysLate` days past its due date, or null when nothing is charged. */
export function lateFeeCharge(rule: LateFeeRuleValues, daysLate: number, appliedToDue: number, alreadyCollected = 0): LateFeeCharge | null {
  if (appliedToDue <= 0) return null;
  const charged = daysBeyondGrace(daysLate, rule.graceDays);
  if (charged <= 0) return null;
  const already = Math.max(0, alreadyCollected);
  let total: number;
  let charge: number;
  if (rule.type === 'FLAT' || rule.type === 'PER_DAY') {
    const raw = rule.type === 'FLAT' ? (rule.amount ?? 0) : (rule.amount ?? 0) * charged;
    total = round2(rule.capPerDue != null ? Math.min(raw, rule.capPerDue) : raw);
    charge = Math.max(0, total - already);
  } else if (rule.type === 'PERCENT') {
    const raw = round2((appliedToDue * (rule.percent ?? 0)) / 100);
    total = rule.capPerDue != null ? Math.min(raw, rule.capPerDue) : raw;
    charge = rule.capPerDue != null ? Math.max(0, Math.min(raw, rule.capPerDue - already)) : raw;
  } else {
    return null;
  }
  charge = round2(charge);
  if (charge <= 0) return null;
  return { daysLate, daysCharged: charged, baseAmount: appliedToDue, computedTotal: total, alreadyCollected: already, amount: charge };
}
