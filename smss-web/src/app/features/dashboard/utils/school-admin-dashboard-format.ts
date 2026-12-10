import type { ApexOptions } from 'ng-apexcharts';
import { formatInr } from '../../../core/utils/currency';
import { SchoolAdminDashboard } from '../models/school-admin-dashboard.model';
import { ChartColors, FALLBACK_COLORS, compactInr } from './super-admin-charts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11-01" -> "November 2026" (no Date object: no time-zone surprises). */
export function monthLabel(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  return `${MONTHS[m - 1] ?? ''} ${y}`;
}

/** "2026-11-01" -> "2026-11", the month the Class-wise Fee Report filters on. */
export function monthParam(isoDate: string): string {
  return isoDate.slice(0, 7);
}

/** Indian digit grouping, whole rupees: 1234567 -> "₹12,34,567". Paise only when there are some. */
export function inr(amount: number): string {
  return Number.isInteger(amount) ? '₹' + amount.toLocaleString('en-IN') : formatInr(amount);
}

export interface DashboardCard {
  id: string;
  label: string;
  value: string;
  note: string;
  /** A second line under the note (the salary part of an expense figure). */
  sub?: string;
  /** What the card counts, shown as a tooltip. */
  hint: string;
  icon: 'users' | 'circle-check' | 'circle-alert' | 'indian-rupee' | 'wallet' | 'coins' | 'calendar-check' | 'user-plus' | 'truck' | 'user';
  tone: 'primary' | 'success' | 'danger' | 'warning' | 'info';
  /** In-app link; only the not-paid card has one. */
  link?: { path: string; query: Record<string, string> };
  /** "No expenses recorded" and similar: shown in smaller type, never as a number. */
  muted?: boolean;
}

/** The fee figures of a year with no fee items: not zeros, a plain "no fee structure yet". */
function noFeeStructure(id: string, label: string, d: SchoolAdminDashboard): DashboardCard {
  return {
    id, label, value: 'No fee structure yet', note: d.session ? `Nothing is assigned for ${d.session.name}` : 'No academic year', icon: 'indian-rupee', tone: 'warning', muted: true,
    hint: 'No fee has been assigned to any student for this academic year yet, so there is nothing to count (this is not zero).',
  };
}

/** The month's money tiles count the viewed year's fees only, and the label says which year. */
function receivedLabel(d: SchoolAdminDashboard): string {
  return d.session ? `Received this month (${d.session.name} fees)` : 'Received this month';
}

export function studentsAndFeesCards(d: SchoolAdminDashboard, feesOpen = true): DashboardCard[] {
  const month = monthLabel(d.monthStart);
  const year = d.session?.name ?? 'the academic year';
  const students: DashboardCard = {
    id: 'total-students', label: 'Total students', value: String(d.totalStudents), note: d.session ? `Enrolled in ${year}` : 'No academic year',
    hint: `Active students with an Active enrolment in ${year}.`, icon: 'users', tone: 'primary',
  };
  const received = receivedLabel(d);
  if (!feesOpen) return [students];
  if (!d.hasFeeSetup) {
    return [students, noFeeStructure('paid', 'Paid this month', d), noFeeStructure('not-paid', 'Not paid this month', d), noFeeStructure('collected', received, d), noFeeStructure('outstanding', 'Outstanding this month', d)];
  }
  return [
    students,
    {
      id: 'paid', label: 'Paid this month', value: String(d.studentsPaidThisMonth), note: `Fully paid, ${month}`, icon: 'circle-check', tone: 'success',
      hint: 'Students with at least one fee due this month where every due this month is fully paid (a discounted due counts as paid). Students with no due this month are not counted.',
    },
    {
      id: 'not-paid', label: 'Not paid this month', value: String(d.studentsNotPaidThisMonth), note: 'Unpaid or part-paid. Tap to see the report', icon: 'circle-alert', tone: 'danger',
      hint: 'Students with at least one due this month that is unpaid or part-paid. Opens the Class-wise Fee Report for this month.',
      link: { path: '/fee-reports/class', query: { month: monthParam(d.monthStart) } },
    },
    {
      id: 'collected', label: received, value: inr(d.feeCollectedThisMonth), note: month, icon: 'indian-rupee', tone: 'info',
      hint: `Cash received this month against ${year} installments, on payments that are not voided, net of any concession given at payment. Tax is not included. Installments of another academic year paid this month are not in this figure, so it is not the total cash received.`,
    },
    {
      id: 'outstanding', label: 'Outstanding this month', value: inr(d.feeOutstandingThisMonth), note: 'Unpaid balance of this month\'s dues', icon: 'wallet', tone: 'warning',
      hint: `The unpaid balance of ${year} fee dues whose due date is in this month, for Active students.`,
    },
  ];
}

export function moneyCards(d: SchoolAdminDashboard, feesOpen = true): DashboardCard[] {
  const month = monthLabel(d.monthStart);
  const session = d.session ? `Academic Year ${d.session.name}` : 'No current academic year';
  const incomeHint = 'Fees received against this academic year\'s installments (cash, net of concession). Other income and late fees are not in this figure; Net this month counts all money in. It is not the total cash received: another year\'s installments paid at the same time are not here.';
  const cards: DashboardCard[] = [
    d.hasFeeSetup
      ? { id: 'income-month', label: receivedLabel(d), value: inr(d.incomeThisMonth), note: month, hint: incomeHint, icon: 'indian-rupee', tone: 'success' as const }
      : noFeeStructure('income-month', receivedLabel(d), d),
    d.hasFeeSetup
      ? { id: 'late-fee', label: 'Late fee collected this month', value: d.lateFeeCollectedThisMonth == null ? 'Unavailable' : inr(d.lateFeeCollectedThisMonth), note: `For ${d.session?.name ?? 'the year'}, ${month}`, icon: 'indian-rupee', tone: 'info' as const, muted: d.lateFeeCollectedThisMonth == null,
          hint: `Late fee charged at payment this month on ${d.session?.name ?? 'the year'} installments, on payments that are not voided. It is on its own: Fees received does not include it, and the tax on it is in the tax report.`, link: { path: '/fee-reports/late-fee', query: {} } }
      : noFeeStructure('late-fee', 'Late fee collected this month', d),
    d.session && !d.hasFeeSetup ? noFeeStructure('income-session', 'Fees received for this session', d)
    : d.session
      ? { id: 'income-session', label: 'Fees received for this session', value: inr(d.incomeThisSession ?? 0), note: session, hint: incomeHint, icon: 'indian-rupee', tone: 'success' as const }
      : { id: 'income-session', label: 'Fees received for this session', value: 'Not set up yet', note: 'Add a current academic year', hint: 'The session is the current academic year.', icon: 'indian-rupee', tone: 'warning' as const, muted: true },
    expensesCard(d, 'expenses-month', 'Expenses this month', d.expensesThisMonth, d.money?.salaryThisMonth, month, `Recorded expenses plus salaries paid in ${month}, by the date paid. Voided entries are not counted.`),
    d.session || !d.expensesSetUp
      ? expensesCard(d, 'expenses-session', 'Expenses this session', d.expensesThisSession, d.money?.salaryThisSession, session, `Recorded expenses plus salaries paid on any date of ${d.session?.name ?? 'the academic year'}, by the date paid. Voided entries are not counted. Same figure as Finance Reports for this academic year.`)
      : { id: 'expenses-session', label: 'Expenses this session', value: 'Not set up yet', note: 'Add a current academic year', hint: 'The session is the current academic year.', icon: 'coins', tone: 'warning' as const, muted: true },
    netCard(d, month),
  ];
  // Finance locked: the school's own money is not shown at all; the fee cards stay (fees are open)
  // Fees locked: the fee cards go; expenses and net belong to Finance
  const finance = ['expenses-month', 'expenses-session', 'net-month'];
  return cards.filter((c) => (finance.includes(c.id) ? !d.financeLocked : feesOpen));
}

/** Money out of one period, with its salary part on a line of its own. None recorded is said in words; unreadable is "Unavailable", never 0. */
function expensesCard(d: SchoolAdminDashboard, id: string, label: string, amount: number | null, salary: number | null | undefined, note: string, hint: string): DashboardCard {
  if (!d.expensesSetUp || amount == null) return { id, label, value: 'Unavailable', note: 'Could not be loaded', hint, icon: 'coins', tone: 'warning', muted: true };
  if (amount === 0) return { id, label, value: 'No expenses recorded', note, hint, icon: 'coins', tone: 'info', muted: true };
  return { id, label, value: inr(amount), note, sub: `Of which salaries: ${inr(salary ?? 0)}`, hint, icon: 'coins', tone: 'danger' };
}

function netCard(d: SchoolAdminDashboard, month: string): DashboardCard {
  const base = { id: 'net-month', label: 'Net this month', icon: 'wallet' as const, hint: `All money received in ${month} (fees, late fees, tax on fees and other income) minus expenses and salaries paid, by the date of each. Voided entries are not counted.` };
  const m = d.money;
  if (!m || d.expensesThisMonth == null) return { ...base, value: 'Unavailable', note: 'Could not be loaded', tone: 'warning', muted: true };
  // inr() puts the sign after the rupee symbol, so a loss is written with the sign first
  const signed = (n: number) => (n < 0 ? `-${inr(-n)}` : inr(n));
  return { ...base, value: signed(m.netThisMonth), note: month, sub: `${inr(m.moneyInThisMonth)} in, ${inr(d.expensesThisMonth)} out`, tone: m.netThisMonth < 0 ? 'danger' : 'success' };
}

export interface AttendanceView {
  marked: boolean;
  value: string;
  note: string;
}

export function attendanceView(d: SchoolAdminDashboard): AttendanceView {
  if (d.monthClamped) return { marked: false, value: 'Not for this year', note: 'Today is outside the academic year you are viewing' };
  if (d.attendanceMarkedToday <= 0) return { marked: false, value: 'Not marked yet', note: 'No attendance has been marked today' };
  return { marked: true, value: `${d.attendancePresentToday} present`, note: `out of ${d.attendanceMarkedToday} students marked today` };
}

export interface EmployeeLine {
  label: string;
  count: number;
}

export function employeeLines(d: SchoolAdminDashboard): EmployeeLine[] {
  const e = d.employees;
  return [
    { label: 'Teachers', count: e.teachers },
    { label: 'Accountants', count: e.accountants },
    { label: 'Admission staff', count: e.admissionStaff },
    { label: 'Drivers', count: e.drivers },
    { label: 'Other staff', count: e.other },
  ];
}

/** True when there is nothing to show yet: no students and no employees (a brand-new school). */
export function isEmptyDashboard(d: SchoolAdminDashboard): boolean {
  return d.totalStudents === 0 && d.employees.total === 0;
}

const BASE_CHART = { fontFamily: 'inherit', toolbar: { show: false }, zoom: { enabled: false }, animations: { enabled: true, speed: 400 } };

/** Paid vs not paid students this month. */
export function paidDonutOptions(d: SchoolAdminDashboard, c: ChartColors = FALLBACK_COLORS): ApexOptions {
  return {
    chart: { ...BASE_CHART, type: 'donut', height: 240 },
    series: [d.studentsPaidThisMonth, d.studentsNotPaidThisMonth],
    labels: ['Paid', 'Not paid'],
    colors: [c.success, c.danger],
    dataLabels: { enabled: false },
    legend: { position: 'bottom' },
    plotOptions: { pie: { donut: { size: '68%', labels: { show: true, name: { fontSize: '12px', offsetY: -4 }, value: { fontSize: '22px', offsetY: 2 }, total: { show: true, label: 'With dues', fontSize: '12px', formatter: () => String(d.studentsPaidThisMonth + d.studentsNotPaidThisMonth) } } } } },
    stroke: { width: 2 },
  } as ApexOptions;
}

/** Fees received vs expenses, this month and this session. Expenses are left out entirely when they could not be read (no fake zero bars). */
export function incomeExpenseOptions(d: SchoolAdminDashboard, c: ChartColors = FALLBACK_COLORS): ApexOptions {
  const cats = d.session ? ['This month', 'This session'] : ['This month'];
  const income = d.session ? [d.incomeThisMonth, d.incomeThisSession ?? 0] : [d.incomeThisMonth];
  const series = [{ name: 'Fees received', data: income }];
  const colors = [c.success];
  if (d.expensesSetUp) {
    series.push({ name: 'Expenses', data: d.session ? [d.expensesThisMonth ?? 0, d.expensesThisSession ?? 0] : [d.expensesThisMonth ?? 0] });
    colors.push(c.danger);
  }
  return {
    chart: { ...BASE_CHART, type: 'bar', height: 260 },
    series,
    colors,
    plotOptions: { bar: { borderRadius: 8, borderRadiusApplication: 'end', columnWidth: '45%' } },
    dataLabels: { enabled: false },
    xaxis: { categories: cats, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { min: 0, labels: { formatter: (v: number) => compactInr(v) } },
    grid: { borderColor: c.grid, strokeDashArray: 4 },
    legend: { position: 'bottom' },
    tooltip: { y: { formatter: (v: number) => formatInr(v) } },
  } as ApexOptions;
}
