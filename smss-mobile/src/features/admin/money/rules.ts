// Pure money rules (unit-tested). Arithmetic is in whole paise, the same as smss-web; the server computes the real figures.
import type { ConcessionChoice, FeeDue, TaxType } from '../../../api/adminMoney';

export const toPaise = (v: string | number): number => Math.round(Number(v) * 100);
export const rupees = (paise: number): string => (Math.max(paise, 0) / 100).toFixed(2);
export const isMoney = (text: string): boolean => /^\d+(\.\d{1,2})?$/.test(text.trim());
/** A typed amount above zero with at most 2 decimals, else null. */
export const amountOf = (text: string): number | null => (isMoney(text) && toPaise(text) > 0 ? toPaise(text) / 100 : null);

export interface PayRow {
  dueId: number;
  feeTypeId: number | null;
  feeTypeName: string;
  dueDate: string;
  status: string;
  yearName?: string;
  outstanding: number;
  checked: boolean;
  amount: string;
}

/** What can still be paid, oldest first; an earlier year's arrears start ticked, as on the web. */
export function payRows(dues: FeeDue[], earlierDues: FeeDue[] = []): PayRow[] {
  const earlier = new Set(earlierDues.map((d) => d.feeDueId));
  return [...earlierDues, ...dues.filter((d) => !earlier.has(d.feeDueId))]
    .filter((d) => d.outstanding > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.feeDueId - b.feeDueId)
    .map((d) => ({
      dueId: d.feeDueId,
      feeTypeId: d.feeTypeId ?? null,
      feeTypeName: d.feeTypeName,
      dueDate: d.dueDate,
      status: d.status,
      yearName: earlier.has(d.feeDueId) ? (d.academicYearName ?? 'an earlier year') : undefined,
      outstanding: toPaise(d.outstanding),
      checked: earlier.has(d.feeDueId),
      amount: rupees(toPaise(d.outstanding)),
    }));
}

export function rowError(r: PayRow): string | null {
  if (!r.checked) return null;
  if (!r.amount.trim()) return 'Enter an amount';
  if (!isMoney(r.amount)) return 'Use at most 2 decimal places';
  const p = toPaise(r.amount);
  if (p < 1) return 'At least ₹0.01';
  return p > r.outstanding ? `At most ₹${rupees(r.outstanding)} (what is outstanding)` : null;
}

export const selectedLines = (rows: readonly PayRow[]) => rows.filter((r) => r.checked && !rowError(r)).map((row) => ({ row, paise: toPaise(row.amount) }));

export const concessionApplies = (c: ConcessionChoice, rows: readonly PayRow[]) => selectedLines(rows).some((l) => c.applicableFeeTypeId == null || l.row.feeTypeId === c.applicableFeeTypeId);

export function concessionPaise(type: 'PERCENTAGE' | 'FIXED', value: number, base: number): number {
  if (base <= 0 || value <= 0) return 0;
  return Math.min(type === 'PERCENTAGE' ? Math.floor((base * Math.round(value * 100) + 5000) / 10000) : Math.round(value * 100), base);
}

export const taxPaise = (fee: number, ratePercent: number) => Math.floor((fee * Math.round(ratePercent * 100) + 5000) / 10000);

export function paymentPreview(rows: readonly PayRow[], concession: ConcessionChoice | null, tax: TaxType | null) {
  const lines = selectedLines(rows);
  const gross = lines.reduce((s, l) => s + l.paise, 0);
  const base = concession ? lines.filter((l) => concession.applicableFeeTypeId == null || l.row.feeTypeId === concession.applicableFeeTypeId).reduce((s, l) => s + l.paise, 0) : 0;
  const discount = concession && base > 0 ? Math.min(concessionPaise(concession.concessionType, concession.value, base), base, gross) : 0;
  const net = Math.max(gross - discount, 0);
  const taxed = tax && net > 0 ? taxPaise(net, tax.ratePercent) : 0;
  return { gross, discount, net, tax: taxed, total: net + taxed, waived: !!concession && discount > 0 && net === 0 };
}

/** Cash may be more than the total (change is given back); every other mode must be exact. */
export function receivedCheck(text: string, total: number, mode: string): { error: string | null; change: number } {
  if (!text.trim()) return { error: 'Enter the amount received', change: 0 };
  if (!isMoney(text)) return { error: 'Use at most 2 decimal places', change: 0 };
  const got = toPaise(text);
  if (mode === 'Cash') return got >= total ? { error: null, change: got - total } : { error: `Cash received must be at least ₹${rupees(total)}`, change: 0 };
  return got === total ? { error: null, change: 0 } : { error: `For ${mode} the amount must be exactly ₹${rupees(total)}`, change: 0 };
}

export function allocateOldestFirst(rows: readonly PayRow[], paise: number): PayRow[] {
  let left = paise;
  return rows.map((r) => {
    const take = Math.min(Math.max(left, 0), r.outstanding);
    left -= take;
    return take > 0 ? { ...r, checked: true, amount: rupees(take) } : { ...r, checked: false, amount: rupees(r.outstanding) };
  });
}

/** An id the server uses to ignore a repeat of the same save. It only has to be unique, not secret. */
export const newRequestId = (): string =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r % 4) + 8).toString(16);
  });

export const financialYearOf = (today: string): number => (Number(today.slice(5, 7)) >= 4 ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1);
