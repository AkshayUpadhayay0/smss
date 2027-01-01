import type { SchoolAdminDashboard } from '../src/api/admin';
import { admissionsCard, adminView, feeCards, groupIndian, headTiles, inr, isEmptySchool, moneyCards, monthLabel } from '../src/features/admin/derive';

const dashboard = (over: Partial<SchoolAdminDashboard> = {}): SchoolAdminDashboard => ({
  today: '2026-11-30',
  monthStart: '2026-11-01',
  monthEnd: '2026-11-30',
  session: { academicYearId: 3, name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' },
  totalStudents: 6,
  studentsPaidThisMonth: 2,
  studentsNotPaidThisMonth: 2,
  feeCollectedThisMonth: 2500,
  feeOutstandingThisMonth: 1100,
  incomeThisMonth: 2500,
  incomeThisSession: 2700,
  expensesSetUp: true,
  expensesThisMonth: 400,
  expensesThisSession: 1200,
  money: { salaryThisMonth: 300, salaryThisSession: 900, moneyInThisMonth: 250, netThisMonth: -150 },
  attendanceMarkedToday: 3,
  attendancePresentToday: 2,
  newAdmissionsThisSession: 3,
  employees: { total: 6, teachers: 2, accountants: 1, admissionStaff: 1, drivers: 1, other: 1 },
  activeVehicles: 2,
  ...over,
});

describe('rupees', () => {
  it('groups digits the Indian way', () => {
    expect(groupIndian(0)).toBe('0');
    expect(groupIndian(999)).toBe('999');
    expect(groupIndian(1000)).toBe('1,000');
    expect(groupIndian(123456)).toBe('1,23,456');
    expect(groupIndian(1234567)).toBe('12,34,567');
    expect(groupIndian(-1234567)).toBe('-12,34,567');
  });
  it('shows whole rupees without paise and fractions with two decimals', () => {
    expect(inr(2500)).toBe('₹2,500');
    expect(inr(1234.5)).toBe('₹1,234.50');
    expect(inr(0)).toBe('₹0');
  });
});

it('names the month from the ISO date', () => {
  expect(monthLabel('2026-11-01')).toBe('November 2026');
  expect(monthLabel('2027-01-01')).toBe('January 2027');
});

it('drops the expense and net cards while Finance is locked, keeping the fee cards', () => {
  expect(moneyCards(dashboard({ financeLocked: true })).map((c) => c.id)).toEqual(['income-month', 'income-session']);
  expect(moneyCards(dashboard())).toHaveLength(5);
});

describe('students and fees cards', () => {
  const cards = feeCards(dashboard());
  const by = (id: string) => cards.find((c) => c.id === id)!;
  it('are the five cards with the API figures', () => {
    expect(cards.map((c) => c.id)).toEqual(['total-students', 'paid', 'not-paid', 'collected', 'outstanding']);
    expect(by('total-students').value).toBe('6');
    expect(by('paid').value).toBe('2');
    expect(by('not-paid').value).toBe('2');
    expect(by('collected').value).toBe('₹2,500');
    expect(by('outstanding').value).toBe('₹1,100');
  });
});

describe('money cards', () => {
  const card = (id: string, over: Partial<SchoolAdminDashboard> = {}) => moneyCards(dashboard(over)).find((c) => c.id === id)!;
  it('show expenses with their salary part, and the net of the month', () => {
    expect(card('income-session').note).toContain('Academic Year 2026-27');
    expect(card('expenses-month')).toMatchObject({ value: '₹400', note: 'November 2026 · of which salaries ₹300' });
    expect(card('expenses-session')).toMatchObject({ value: '₹1,200', note: 'Academic Year 2026-27 · of which salaries ₹900' });
    expect(card('net-month')).toMatchObject({ value: '-₹150', note: 'November 2026 · ₹250 in, ₹400 out', tone: 'danger' });
  });
  it('say "No expenses recorded" when there are none', () => {
    expect(card('expenses-month', { expensesThisMonth: 0 }).value).toBe('No expenses recorded');
    expect(card('expenses-session', { expensesThisSession: 0 }).value).toBe('No expenses recorded');
  });
  it('say Unavailable, never a zero, when the figures could not be read', () => {
    const over = { expensesSetUp: false, expensesThisMonth: null, expensesThisSession: null, money: null };
    for (const id of ['expenses-month', 'expenses-session', 'net-month']) expect(card(id, over)).toMatchObject({ value: 'Unavailable', muted: true });
  });
  it('do not invent a session figure without a current academic year', () => {
    const c = moneyCards(dashboard({ session: null, incomeThisSession: null })).find((x) => x.id === 'income-session')!;
    expect(c.value).toBe('Not set up yet');
  });
});

describe('the figures under the header', () => {
  const open = () => true;
  const tile = (id: string, over: Partial<SchoolAdminDashboard> = {}) => headTiles(dashboard({ hasFeeSetup: true, feeOutstandingYear: 9000, pendingAdmissions: 2, ...over }), open).find((t) => t.id === id)!;

  it('are the API figures', () => {
    expect(tile('collected')).toMatchObject({ label: 'Fee collected · Nov', value: '₹2,500' });
    expect(tile('outstanding').value).toBe('₹9,000');
    expect(tile('pending-admissions').value).toBe('2');
    expect(tile('attendance').value).toBe('66%');
  });
  it('never round attendance up to 100%', () => {
    expect(tile('attendance', { attendanceMarkedToday: 400, attendancePresentToday: 399 }).value).toBe('99%');
    expect(tile('attendance', { attendanceMarkedToday: 0, attendancePresentToday: 0 }).value).toBe('Not marked');
  });
  it('say why instead of showing a zero', () => {
    expect(tile('outstanding', { feeOutstandingYear: null }).value).toBe('Unavailable');
    expect(tile('pending-admissions', { pendingAdmissions: null }).value).toBe('Unavailable');
    expect(tile('collected', { hasFeeSetup: false }).value).toBe('No fees set up');
    expect(adminView(dashboard({ hasFeeSetup: false }), open).month.find((c) => c.id === 'paid')!.value).toBe('No fees set up');
  });
});

describe('admissions and an empty school', () => {
  it('new admissions need a current academic year', () => {
    expect(admissionsCard(dashboard()).value).toBe('3');
    expect(admissionsCard(dashboard({ session: null, newAdmissionsThisSession: null })).value).toBe('Not set up yet');
  });
  it('a school with no students and no staff is empty', () => {
    expect(isEmptySchool(dashboard())).toBe(false);
    expect(isEmptySchool(dashboard({ totalStudents: 0, employees: { total: 0, teachers: 0, accountants: 0, admissionStaff: 0, drivers: 0, other: 0 } }))).toBe(true);
  });
});
