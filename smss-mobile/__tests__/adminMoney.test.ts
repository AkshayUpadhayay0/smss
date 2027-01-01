import { allocateOldestFirst, amountOf, concessionPaise, financialYearOf, newRequestId, paymentPreview, payRows, receivedCheck, rowError, taxPaise } from '../src/features/admin/money/rules';

const due = (feeDueId: number, dueDate: string, outstanding: number, feeTypeId = 1) => ({
  feeDueId, feeTypeId, feeTypeName: 'Tuition', frequencyName: 'Monthly', dueDate, amountDue: outstanding, amountPaid: 0, outstanding, status: 'Pending',
});

it('rounds tax and percentage concessions half up in whole paise', () => {
  expect(taxPaise(33333, 5)).toBe(1667);
  expect(taxPaise(10, 5)).toBe(1);
  expect(taxPaise(30, 5)).toBe(2);
  expect(concessionPaise('PERCENTAGE', 12.5, 10001)).toBe(1250);
  expect(concessionPaise('FIXED', 500, 10000)).toBe(10000);
});

it('accepts only an amount above zero with at most two decimals', () => {
  expect(amountOf(' 10.50 ')).toBe(10.5);
  for (const bad of ['0', '-1', '1.005', 'abc', '']) expect(amountOf(bad)).toBeNull();
});

it('lists earlier years first and ticked, and pays the oldest first', () => {
  const rows = payRows([due(2, '2026-05-10', 200), due(3, '2026-04-10', 100), due(4, '2026-06-10', 0)], [due(1, '2025-03-10', 50)]);
  expect(rows.map((r) => [r.dueId, r.checked])).toEqual([[1, true], [3, false], [2, false]]);
  const paid = allocateOldestFirst(rows, 17000);
  expect(paid.map((r) => [r.checked, r.amount])).toEqual([[true, '50.00'], [true, '100.00'], [true, '20.00']]);
  expect(rowError({ ...paid[2], amount: '200.01' })).toMatch('At most');
});

it('takes the concession off only its own fee, then adds tax', () => {
  const rows = payRows([due(1, '2026-04-10', 100, 1), due(2, '2026-05-10', 100, 2)]).map((r) => ({ ...r, checked: true }));
  const concession = { concessionId: 9, concessionName: 'Sibling', concessionType: 'PERCENTAGE' as const, value: 10, applicableFeeTypeId: 2 };
  const tax = { taxTypeId: 1, taxName: 'GST', ratePercent: 5, isActive: true };
  expect(paymentPreview(rows, concession, tax)).toEqual({ gross: 20000, discount: 1000, net: 19000, tax: 950, total: 19950, waived: false });
});

it('gives change for cash only', () => {
  expect(receivedCheck('200', 15000, 'Cash')).toEqual({ error: null, change: 5000 });
  expect(receivedCheck('100', 15000, 'Cash').error).toMatch('at least');
  expect(receivedCheck('200', 15000, 'UPI').error).toMatch('exactly');
});

it('makes a UUID and knows the April year', () => {
  expect(newRequestId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect([financialYearOf('2026-03-31'), financialYearOf('2026-04-01')]).toEqual([2025, 2026]);
});
