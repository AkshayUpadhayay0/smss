import { defaultYears, longEnough, willDo } from '../src/features/admin/lifecycle/rules';

const year = (academicYearId: number, startDate: string, isCurrent = false) => ({ academicYearId, yearName: String(academicYearId), startDate, isCurrent });

it('promotes the current year into the next one, else the previous into the current', () => {
  expect(defaultYears([year(2, '2026-04-01', true), year(3, '2027-04-01')])).toEqual({ source: 2, target: 3 });
  expect(defaultYears([year(1, '2025-04-01'), year(2, '2026-04-01', true)])).toEqual({ source: 1, target: 2 });
  expect(defaultYears([year(2, '2026-04-01', true)])).toEqual({ source: 2, target: null });
});

it('runs the ready rows and only the blocked rows ticked one by one', () => {
  const row = (studentId: string, status: string, decision: string | null = 'PROMOTE') => ({ studentId, status, decision });
  const preview = { rows: [row('a', 'READY'), row('b', 'BLOCKED'), row('c', 'BLOCKED'), row('d', 'READY', null)] };
  expect(willDo(preview as never, new Set(['c'])).map((r) => r.studentId)).toEqual(['a', 'c']);
  expect([longEnough('too short'), longEnough('long enough')]).toEqual([false, true]);
});
