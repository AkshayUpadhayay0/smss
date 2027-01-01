import { leaveProblem, monthFee, unpaid } from '../src/features/student/rules';

const due = (dueDate: string, balance: number, status = 'Pending') => ({ feeTypeName: 'Tuition', dueDate, amountDue: 500, amountPaid: 500 - balance, balance, status });

test('the month card reads only the instalments of the server month', () => {
  expect(monthFee([due('2027-01-10', 0, 'Paid'), due('2026-12-10', 500, 'Overdue')], '2027-01-01')).toMatchObject({ title: 'January 2027 fee', state: 'Paid', balance: 0 });
  expect(monthFee([due('2027-01-10', 200)], '2027-01-01')).toMatchObject({ state: 'Due', balance: 200 });
  expect(monthFee([due('2027-01-10', 200, 'Overdue')], '2027-01-20').state).toBe('Overdue');
  expect(monthFee([], '2027-01-01').state).toBe('None');
});

test('unpaid instalments, oldest first', () => {
  expect(unpaid([due('2027-02-10', 5), due('2027-01-10', 5), due('2026-12-10', 0)]).map((d) => d.dueDate)).toEqual(['2027-01-10', '2027-02-10']);
});

test('a leave request is checked before it is sent', () => {
  const ok = { leaveTypeId: 1, fromDate: '2027-01-02', toDate: '2027-01-02', reason: 'fever' };
  expect(leaveProblem(ok)).toBeNull();
  expect(leaveProblem({ ...ok, leaveTypeId: null })).toBeTruthy();
  expect(leaveProblem({ ...ok, toDate: '2027-01-01' })).toBeTruthy();
  expect(leaveProblem({ ...ok, reason: '  ' })).toBeTruthy();
});
