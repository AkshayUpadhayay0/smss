import { concessionValueError, defaultStart, impactMessage, lateError, lineError, rateError, removalMessage, toLineRequest, totalsByFrequency, type LateForm, type LineForm } from '../src/features/admin/feesetup/rules';
import { academicYearName, hasDuplicateLines, slotError, validOrder } from '../src/features/admin/setup/rules';

const frequencies = [
  { frequencyId: 1, frequencyName: 'Monthly', frequencyCode: 'MONTHLY' },
  { frequencyId: 2, frequencyName: 'One time', frequencyCode: 'ONE_TIME' },
];
const year = { start: '2026-04-01', end: '2027-03-31' };
const line: LineForm = { key: 0, feeTypeId: 5, frequencyId: 1, amount: '1200.50', dueDay: '10', effectiveFrom: '2026-04-01' };
const late: LateForm = { enabled: true, ruleType: 'FLAT', amount: '50', percent: '', graceDays: '5', capPerDue: '', taxApplies: false, feeTypeIds: [5], effectiveFrom: '2026-12-31' };

test('concession and tax values', () => {
  expect(concessionValueError('PERCENTAGE', '101')).toMatch(/100/);
  expect(concessionValueError('FIXED', '101')).toBeNull();
  expect(concessionValueError('FIXED', '0')).not.toBeNull();
  expect(concessionValueError('FIXED', '1.234')).not.toBeNull();
  expect(rateError('0')).toBeNull();
  expect(rateError('')).not.toBeNull();
});

test('late fee rule', () => {
  expect(lateError(late, '2026-12-31', '2026-04-01')).toBeNull();
  expect(lateError({ ...late, effectiveFrom: '2026-03-01' }, '2026-12-31', '2026-04-01')).toMatch(/earlier/);
  expect(lateError({ ...late, feeTypeIds: [] }, '2026-12-31', null)).toMatch(/fee type/);
  // switched off: the rest is not checked
  expect(lateError({ ...late, enabled: false, amount: '' }, '2026-12-31', null)).toBeNull();
  expect(impactMessage({ effectiveFrom: '2026-04-01', newlyChargeableCount: 2, newlyChargeableStudents: 1, newlyChargeableTotal: 100, changedCount: 0, changedDifference: 0, noLongerCount: 0, noLongerTotal: 0 })).toMatch(/2 installments of 1 student/);
});

test('fee structure lines', () => {
  expect(lineError(line, frequencies, year)).toBeNull();
  expect(lineError({ ...line, dueDay: '' }, frequencies, year)).toMatch(/due day/);
  expect(lineError({ ...line, effectiveFrom: '2027-04-01' }, frequencies, year)).toMatch(/inside/);
  // a one-time fee has no due day
  expect(toLineRequest({ ...line, frequencyId: 2 }, frequencies).dueDay).toBeNull();
  expect(totalsByFrequency([line, { ...line, key: 1 }, { ...line, key: 2, frequencyId: 2, amount: '10' }], frequencies)).toEqual([
    { name: 'Monthly', total: 2401 },
    { name: 'One time', total: 10 },
  ]);
  expect(defaultStart(year, '2026-12-31', true)).toBe('2026-12-31');
  expect(defaultStart(year, '2026-12-31', false)).toBe('2026-04-01');
  expect(removalMessage({ kind: 'LINE_REMOVAL', duesCount: 3, totalAmount: 30, lines: [{ feeTypeName: 'Tuition', pastCount: 1, pastAmount: 10, futureCount: 2, futureAmount: 20 }] })).toMatch(/Tuition: 3 unpaid/);
});

test('school setup rules', () => {
  expect(academicYearName('2026-04-01', '2027-03-31')).toBe('2026-27');
  expect(academicYearName('2026-01-01', '2026-12-31')).toBe('2026');
  expect(academicYearName('2026-04-01', '2026-04-01')).toBeNull();
  expect(validOrder('2')).toBeTruthy();
  expect(validOrder('abc')).toBeFalsy();
  const row = { classId: 1, dayOfWeek: 2 } as Parameters<typeof hasDuplicateLines>[0][number];
  expect(hasDuplicateLines([row, { ...row }])).toBe(true);
  expect(hasDuplicateLines([row, { ...row, dayOfWeek: 3 }])).toBe(false);
  const slot = { slotType: 'PERIOD', periodNumber: '1', label: '', startTime: '08:00', endTime: '08:40' } as Parameters<typeof slotError>[0];
  expect(slotError(slot)).toBeNull();
  expect(slotError({ ...slot, endTime: '07:00' })).toMatch(/after/);
  expect(slotError({ ...slot, slotType: 'BREAK' })).toMatch(/label/);
});
