import type { ApexOptions } from 'ng-apexcharts';
import { formatInr } from '../../../core/utils/currency';
import type { FeatureCode } from '../../../core/config/features';
import type { IconName } from '../../../shared/components/icon/icons';
import { SchoolAdminDashboard } from '../models/school-admin-dashboard.model';
import { ChartColors, FALLBACK_COLORS } from './super-admin-charts';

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

/** A count with Indian digit grouping: 126680 -> "1,26,680". */
export function count(n: number): string {
  return n.toLocaleString('en-IN');
}

/** Whole rupees with Indian grouping, for cards and chart axes: 1234567.4 -> "₹12,34,567", a loss is signed in front ("-₹9,801"). The exact paise are in the tooltip (see <see cref="cardTitle"/>). */
export function inr(amount: number): string {
  const whole = Math.round(Math.abs(amount));
  return (amount < 0 && whole > 0 ? '-' : '') + '₹' + whole.toLocaleString('en-IN');
}

/** A percentage to one decimal, without a trailing ".0": 93.33 -> "93.3%", 100 -> "100%". */
export function percent(part: number, whole: number): string {
  const p = Math.round((part * 1000) / whole) / 10;
  return `${p.toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`;
}

export type CardTone = 'primary' | 'success' | 'danger' | 'warning' | 'info' | 'neutral';

export interface DashboardCard {
  id: string;
  label: string;
  value: string;
  note: string;
  /** A second line under the note (the salary part of an expense figure). */
  sub?: string;
  /** A short sentence saying what the figure includes, always visible (the Net card). */
  explain?: string;
  /** A small detail line under the note (the employee groups). */
  detail?: string;
  /** What the card counts, shown as a tooltip. */
  hint: string;
  /** The exact amount with its paise, appended to the tooltip of a rupee card. */
  exact?: string;
  icon: IconName;
  /** Amber (warning) is only for something that needs attention; green is OK; the rest are neutral information. */
  tone: CardTone;
  /** In-app link: every card opens its own report or list. */
  link?: { path: string; query?: Record<string, string> };
  /** "No expenses recorded" and similar: shown in smaller type, never as a number. */
  muted?: boolean;
}

/** The tooltip of a card: what it counts, then the exact amount when it is a rupee figure shown in whole rupees. */
export function cardTitle(c: DashboardCard): string {
  return c.exact ? `${c.hint} Exact: ${c.exact}.` : c.hint;
}

type Open = (code: FeatureCode) => boolean;

/** The fee figures of a year with no fee items: not zeros, a plain "no fee structure yet". */
function noFeeStructure(id: string, label: string, d: SchoolAdminDashboard): DashboardCard {
  return {
    id, label, value: 'No fee structure yet', note: d.session ? `Nothing is assigned for ${d.session.name}` : 'No academic year', icon: 'indian-rupee', tone: 'warning', muted: true,
    hint: 'No fee has been assigned to any student for this academic year yet, so there is nothing to count (this is not zero).',
  };
}

/** The tone of a "things waiting" figure: amber only when something is waiting, otherwise plain information. */
const waiting = (n: number): CardTone => (n > 0 ? 'warning' : 'neutral');

/** The employee groups with their counts, empty groups left out: "Teachers 2 · Accountants 1". */
export function employeeDetail(d: SchoolAdminDashboard): string {
  return employeeLines(d).filter((l) => l.count > 0).map((l) => `${l.label} ${count(l.count)}`).join(' · ');
}

/** The six key figures, in order. A card of a locked module is left out, and a card that is not a number says so in words (never 0). */
export function kpiCards(d: SchoolAdminDashboard, open: Open = () => true): DashboardCard[] {
  const month = monthLabel(d.monthStart);
  const year = d.session?.name ?? 'the academic year';
  const cards: DashboardCard[] = [];

  // the head count is the one figure that is never hidden (the dashboard itself is never locked); it only stops being a link while Students is locked
  cards.push({
    id: 'total-students', label: 'Total Students', value: count(d.totalStudents), note: d.session ? `Enrolled in ${year}` : 'No academic year', icon: 'graduation-cap', tone: 'primary',
    hint: `Active students with an Active enrolment in ${year}.`, link: open('STUDENTS') ? { path: '/students' } : undefined,
  });

  if (open('EMPLOYEES')) {
    cards.push({
      id: 'employees', label: 'Total Employees', value: count(d.employees.total), note: 'Active staff', detail: employeeDetail(d) || undefined, icon: 'users', tone: 'info',
      hint: 'Active employees. Teaching staff are teachers; the rest are grouped by designation (accountant, admission, driver); any other designation is other staff.', link: { path: '/employees' },
    });
  }

  if (open('ATTENDANCE')) cards.push(attendanceCard(d));

  if (open('FEES')) {
    if (!d.hasFeeSetup) {
      cards.push(noFeeStructure('collected', 'Fee Collected', d), noFeeStructure('outstanding', 'Fee Outstanding', d));
    } else {
      cards.push({
        id: 'collected', label: 'Fee Collected', value: inr(d.feeCollectedThisMonth), note: `${month} · ${year} fees`, icon: 'indian-rupee', tone: 'success',
        exact: formatInr(d.feeCollectedThisMonth), link: { path: '/fee-dashboard' },
        hint: `Cash received this month against ${year} installments, on payments that are not voided, net of any concession given at payment. Tax is not included. Installments of another academic year paid this month are not in this figure, so it is not the total cash received.`,
      });
      cards.push(d.feeOutstandingYear == null
        ? { id: 'outstanding', label: 'Fee Outstanding', value: 'Unavailable', note: 'Could not be loaded', icon: 'wallet', tone: 'warning', muted: true, hint: `The year-wide unpaid balance of ${year} could not be worked out.`, link: { path: '/fee-dashboard' } }
        : {
          id: 'outstanding', label: 'Fee Outstanding', value: inr(d.feeOutstandingYear), note: `All installments of ${year}`, icon: 'wallet', tone: waiting(d.feeOutstandingYear),
          exact: formatInr(d.feeOutstandingYear), link: { path: '/fee-dashboard' },
          hint: `The unpaid balance of every ${year} installment, due or not yet due, for the year as a whole (the Fee dashboard's own figure). Past-due installments are counted in it; they are called out separately in the alerts.`,
        });
    }
  }

  if (open('STUDENTS')) {
    cards.push(d.pendingAdmissions == null
      ? { id: 'pending-admissions', label: 'Pending Admissions', value: 'Unavailable', note: 'Could not be loaded', icon: 'clipboard-check', tone: 'warning', muted: true, hint: 'The open applications could not be counted.', link: { path: '/admissions' } }
      : {
        id: 'pending-admissions', label: 'Pending Admissions', value: count(d.pendingAdmissions), note: d.pendingAdmissions === 1 ? 'Application waiting' : 'Applications waiting', icon: 'clipboard-check', tone: waiting(d.pendingAdmissions),
        hint: 'Applications still open in the admission pipeline: submitted, under review or approved. Admitted, rejected and cancelled applications are not counted.', link: { path: '/admissions' },
      });
  }
  return cards;
}

/** Today's attendance: present out of the students marked today, school-wide. "Not marked yet" is information, never a 0 %. */
function attendanceCard(d: SchoolAdminDashboard): DashboardCard {
  const base = { id: 'attendance', label: "Today's Attendance", icon: 'calendar-check' as const, link: { path: '/attendance/report' }, hint: 'Students marked Present today out of the students marked today, across the school. Students nobody has marked yet are not counted as absent.' };
  if (d.monthClamped) return { ...base, value: 'Not for this year', note: 'Today is outside the academic year you are viewing', tone: 'neutral', muted: true };
  if (d.attendanceMarkedToday <= 0) return { ...base, value: 'Not marked yet', note: 'No attendance has been marked today', tone: 'neutral', muted: true };
  return { ...base, value: percent(d.attendancePresentToday, d.attendanceMarkedToday), note: `${count(d.attendancePresentToday)} of ${count(d.attendanceMarkedToday)} marked present`, tone: 'success' };
}

/** The smaller figures that sit under the key row. Pending documents and parent details are now alerts (Alerts & Reminders), so they are not repeated here. */
export function glanceCards(d: SchoolAdminDashboard, open: Open = () => true): DashboardCard[] {
  const cards: DashboardCard[] = [];
  if (open('STUDENTS')) {
    cards.push(d.newAdmissionsThisSession == null
      ? { id: 'new-admissions', label: 'New admissions this session', value: 'Not set up yet', note: 'Add a current academic year', icon: 'user-plus', tone: 'neutral', muted: true, hint: 'The session is the current academic year.' }
      : { id: 'new-admissions', label: 'New admissions this session', value: count(d.newAdmissionsThisSession), note: `Academic Year ${d.session?.name}`, icon: 'user-plus', tone: 'neutral',
          hint: 'Active students admitted as New Admission with an admission date inside the viewed academic year. Students entered as existing are not counted.' });
  }
  if (open('TRANSPORT') && d.activeVehicles > 0) {
    cards.push({ id: 'vehicles', label: 'Vehicles', value: count(d.activeVehicles), note: 'Active vehicles', icon: 'truck', tone: 'neutral', hint: 'Active vehicles of the school.' });
  }
  return cards;
}

/**
 * The Finance section: money in and out of the school. It is shown only while Finance is open. "Fees received this month" is the Fee Collected card above, so it is not repeated here.
 * Finance locked: the expense, salary and net figures are not sent at all; Fees locked: the fee cards go.
 */
export function moneyCards(d: SchoolAdminDashboard, feesOpen = true): DashboardCard[] {
  const month = monthLabel(d.monthStart);
  const session = d.session ? `Academic Year ${d.session.name}` : 'No current academic year';
  const incomeHint = 'Fees received against this academic year\'s installments (cash, net of concession). Other income and late fees are not in this figure; Net this month counts all money in. It is not the total cash received: another year\'s installments paid at the same time are not here.';
  const cards: DashboardCard[] = [
    d.hasFeeSetup
      ? { id: 'late-fee', label: 'Late fee collected this month', value: d.lateFeeCollectedThisMonth == null ? 'Unavailable' : inr(d.lateFeeCollectedThisMonth), note: `For ${d.session?.name ?? 'the year'}, ${month}`, icon: 'indian-rupee', tone: 'info' as const, muted: d.lateFeeCollectedThisMonth == null,
          exact: d.lateFeeCollectedThisMonth == null ? undefined : formatInr(d.lateFeeCollectedThisMonth),
          hint: `Late fee charged at payment this month on ${d.session?.name ?? 'the year'} installments, on payments that are not voided. It is on its own: Fees received does not include it, and the tax on it is in the tax report.`, link: { path: '/fee-reports/late-fee' } }
      : noFeeStructure('late-fee', 'Late fee collected this month', d),
    d.session && !d.hasFeeSetup ? noFeeStructure('income-session', 'Fees received for this session', d)
    : d.session
      ? { id: 'income-session', label: 'Fees received for this session', value: inr(d.incomeThisSession ?? 0), note: session, hint: incomeHint, exact: formatInr(d.incomeThisSession ?? 0), icon: 'indian-rupee', tone: 'success' as const }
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
  if (amount === 0) return { id, label, value: 'No expenses recorded', note, hint, icon: 'coins', tone: 'neutral', muted: true };
  return { id, label, value: inr(amount), note, sub: `Of which salaries: ${inr(salary ?? 0)}`, exact: formatInr(amount), hint, icon: 'coins', tone: 'neutral' };
}

/** What "Net this month" is made of, said on the card itself so it is never read as Fee Collected minus expenses. */
export const NET_EXPLAINER = 'Includes fees from all years, late fees, tax on fees and other income, less expenses and salaries.';

function netCard(d: SchoolAdminDashboard, month: string): DashboardCard {
  const base = { id: 'net-month', label: 'Net this month', icon: 'wallet' as const, explain: NET_EXPLAINER, hint: `All money received in ${month} (fees of every academic year, late fees, tax on fees and other income) minus expenses and salaries paid, by the date of each. Voided entries are not counted.` };
  const m = d.money;
  if (!m || d.expensesThisMonth == null) return { ...base, value: 'Unavailable', note: 'Could not be loaded', tone: 'warning', muted: true };
  return {
    ...base, value: inr(m.netThisMonth), note: month, sub: `${inr(m.moneyInThisMonth)} in, ${inr(d.expensesThisMonth)} out`, tone: m.netThisMonth < 0 ? 'danger' : 'success',
    exact: `${m.netThisMonth < 0 ? '-' : ''}${formatInr(Math.abs(m.netThisMonth))}`,
  };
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

/** Fees received vs expenses, this month and this session. Expenses are left out entirely when they could not be read (no fake zero bars). Axis = whole rupees, tooltip = exact paise. */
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
    yaxis: { min: 0, labels: { formatter: (v: number) => inr(v) } },
    grid: { borderColor: c.grid, strokeDashArray: 4 },
    legend: { position: 'bottom' },
    tooltip: { y: { formatter: (v: number) => formatInr(v) } },
  } as ApexOptions;
}
