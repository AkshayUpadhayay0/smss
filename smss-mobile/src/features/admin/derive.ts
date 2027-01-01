import type { SchoolAdminDashboard } from '../../api/admin';
import type { IsOpen } from '../lock/rules';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11-01" -> "November 2026" (string maths: no Date, no time-zone surprises). */
export function monthLabel(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  return `${MONTHS[m - 1] ?? ''} ${y}`;
}

/** Indian digit grouping, written by hand because Intl locale support differs between Android and iOS: 1234567 -> "12,34,567". */
export function groupIndian(n: number): string {
  const s = String(Math.abs(Math.trunc(n)));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3);
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3 : last3;
  return (n < 0 ? '-' : '') + grouped;
}

/** Rupees: whole amounts without paise, otherwise two decimals. 2500 -> "₹2,500", 1234.5 -> "₹1,234.50". */
export function inr(amount: number): string {
  if (Number.isInteger(amount)) return '₹' + groupIndian(amount);
  const [whole, paise] = Math.abs(amount).toFixed(2).split('.');
  return (amount < 0 ? '-' : '') + '₹' + groupIndian(Number(whole)) + '.' + paise;
}

export type CardTone = 'primary' | 'success' | 'danger' | 'warning' | 'info';

export interface AdminCard {
  id: string;
  label: string;
  value: string;
  note: string;
  tone: CardTone;
  /** "No expenses recorded" and similar: shown quieter, never as a number. */
  muted?: boolean;
}

export function feeCards(d: SchoolAdminDashboard): AdminCard[] {
  const month = monthLabel(d.monthStart);
  return [
    { id: 'total-students', label: 'Total students', value: String(d.totalStudents), note: 'Active students', tone: 'primary' },
    { id: 'paid', label: 'Paid this month', value: String(d.studentsPaidThisMonth), note: `Fully paid, ${month}`, tone: 'success' },
    // The web card opens the Class-wise Fee Report; the app has no fee report screen, so this is a plain card.
    { id: 'not-paid', label: 'Not paid this month', value: String(d.studentsNotPaidThisMonth), note: 'Unpaid or part-paid', tone: 'danger' },
    { id: 'collected', label: 'Fee collected this month', value: inr(d.feeCollectedThisMonth), note: 'Cash received, net of concession', tone: 'info' },
    { id: 'outstanding', label: 'Outstanding this month', value: inr(d.feeOutstandingThisMonth), note: "Unpaid balance of this month's dues", tone: 'warning' },
  ];
}

export function moneyCards(d: SchoolAdminDashboard): AdminCard[] {
  const month = monthLabel(d.monthStart);
  const session = d.session ? `Academic Year ${d.session.name}` : 'No current academic year';
  const noYear = (id: string, label: string): AdminCard => ({ id, label, value: 'Not set up yet', note: 'Add a current academic year', tone: 'warning', muted: true });
  // none recorded is said in words; unreadable is "Unavailable", never 0
  const expenses = (id: string, label: string, amount: number | null, salary: number | null | undefined, period: string): AdminCard => {
    if (!d.expensesSetUp || amount === null) return { id, label, value: 'Unavailable', note: 'Could not be loaded', tone: 'warning', muted: true };
    if (amount === 0) return { id, label, value: 'No expenses recorded', note: period, tone: 'info', muted: true };
    return { id, label, value: inr(amount), note: salary == null ? period : `${period} · of which salaries ${inr(salary)}`, tone: 'danger' };
  };
  const m = d.money;
  const net: AdminCard = !m
    ? { id: 'net-month', label: 'Net this month', value: 'Unavailable', note: 'Could not be loaded', tone: 'warning', muted: true }
    : { id: 'net-month', label: 'Net this month', value: m.netThisMonth < 0 ? `-${inr(-m.netThisMonth)}` : inr(m.netThisMonth), note: `${month} · ${inr(m.moneyInThisMonth)} in, ${inr(d.expensesThisMonth ?? 0)} out`, tone: m.netThisMonth < 0 ? 'danger' : 'success' };
  const cards: AdminCard[] = [
    { id: 'income-month', label: 'Fees received this month', value: inr(d.incomeThisMonth), note: `${month}, till today`, tone: 'success' },
    d.session
      ? { id: 'income-session', label: 'Fees received for this session', value: inr(d.incomeThisSession ?? 0), note: `${session}, till today`, tone: 'success' }
      : noYear('income-session', 'Fees received for this session'),
    expenses('expenses-month', 'Expenses this month', d.expensesThisMonth, m?.salaryThisMonth, month),
    d.session || !d.expensesSetUp ? expenses('expenses-session', 'Expenses this session', d.expensesThisSession, m?.salaryThisSession, session) : noYear('expenses-session', 'Expenses this session'),
    net,
  ];
  // Finance locked: the school's own money is not shown at all; the fee cards stay
  return d.financeLocked ? cards.filter((c) => !['expenses-month', 'expenses-session', 'net-month'].includes(c.id)) : cards;
}

export function admissionsCard(d: SchoolAdminDashboard): AdminCard {
  return d.newAdmissionsThisSession === null
    ? { id: 'new-admissions', label: 'New admissions this session', value: 'Not set up yet', note: 'Add a current academic year', tone: 'warning', muted: true }
    : { id: 'new-admissions', label: 'New admissions this session', value: String(d.newAdmissionsThisSession), note: `Academic Year ${d.session?.name ?? ''}`.trim(), tone: 'primary' };
}

export const isEmptySchool = (d: SchoolAdminDashboard): boolean => d.totalStudents === 0 && d.employees.total === 0;

export type TileColor = 'violet' | 'blue' | 'green' | 'grey' | 'orange';
export interface Tile {
  id: string;
  label: string;
  /** A number, or a few words saying why there is no number (never a made-up 0). */
  value: string;
  color: TileColor;
  /** The tab the tile opens, when that screen exists. */
  tab?: 'students' | 'fees' | 'staff';
}

const NO_FEES = 'No fees set up';

/** The six figures under the header, in the design's order, without the locked ones. */
export function headTiles(d: SchoolAdminDashboard, open: IsOpen): Tile[] {
  const tiles: Tile[] = [{ id: 'total-students', label: 'Total students', value: String(d.totalStudents), color: 'violet', tab: open('STUDENTS') ? 'students' : undefined }];
  if (open('EMPLOYEES')) tiles.push({ id: 'employees', label: 'Active employees', value: String(d.employees.total), color: 'blue', tab: 'staff' });
  if (open('ATTENDANCE')) {
    // rounded down, so one absent child in a large school never reads as 100%
    const value = d.attendanceMarkedToday > 0 ? `${Math.floor((d.attendancePresentToday * 100) / d.attendanceMarkedToday)}%` : 'Not marked';
    tiles.push({ id: 'attendance', label: "Today's attendance", value, color: 'green' });
  }
  if (open('STUDENTS')) tiles.push({ id: 'pending-admissions', label: 'Pending admissions', value: d.pendingAdmissions == null ? 'Unavailable' : String(d.pendingAdmissions), color: 'grey', tab: 'students' });
  if (open('FEES')) {
    const none = d.hasFeeSetup === false;
    const month = monthLabel(d.monthStart).slice(0, 3);
    tiles.push({ id: 'collected', label: `Fee collected · ${month}`, value: none ? NO_FEES : inr(d.feeCollectedThisMonth), color: 'green', tab: 'fees' });
    tiles.push({ id: 'outstanding', label: 'Fee outstanding', value: none ? NO_FEES : d.feeOutstandingYear == null ? 'Unavailable' : inr(d.feeOutstandingYear), color: 'orange', tab: 'fees' });
  }
  return tiles;
}

/** What the home shows below the tiles under the school's feature lock: this month, then the academic year. */
export function adminView(d: SchoolAdminDashboard, open: IsOpen) {
  const fees = open('FEES');
  const finance = open('FINANCE') && !d.financeLocked;
  const feeFigure = (c: AdminCard): AdminCard => (d.hasFeeSetup === false ? { ...c, value: NO_FEES, note: 'Set up fees on the web', tone: 'warning', muted: true } : c);
  const dues = fees ? feeCards(d).filter((c) => ['paid', 'not-paid', 'outstanding'].includes(c.id)).map(feeFigure) : [];
  const money = moneyCards(d).filter((c) => (c.id.startsWith('income-') ? fees : finance));
  return {
    month: [...dues, ...money.filter((c) => c.id.endsWith('-month'))],
    year: [...money.filter((c) => c.id.endsWith('-session')), ...(open('STUDENTS') ? [admissionsCard(d)] : [])],
    emptyNote: isEmptySchool(d) && open('STUDENTS') && open('EMPLOYEES') && fees,
  };
}
