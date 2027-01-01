// Pure helpers of the student screens (unit-tested).
import type { MyFeeDue } from '../../api/student';
import { formatMonthYear, parts } from '../../lib/dates';

export interface MonthFee { title: string; state: 'Paid' | 'Due' | 'Overdue' | 'None'; balance: number }

/** The card at the top of My fees: the instalments that fall due in the server's current month. */
export function monthFee(dues: readonly MyFeeDue[], today: string): MonthFee {
  const { year, month } = parts(today);
  const mine = dues.filter((d) => d.dueDate.slice(0, 7) === today.slice(0, 7));
  const balance = mine.reduce((sum, d) => sum + d.balance, 0);
  const state = !mine.length ? 'None' : balance <= 0 ? 'Paid' : mine.some((d) => d.status === 'Overdue') ? 'Overdue' : 'Due';
  return { title: `${formatMonthYear(year, month)} fee`, state, balance };
}

/** What still has to be paid, oldest first. */
export const unpaid = (dues: readonly MyFeeDue[]): MyFeeDue[] => dues.filter((d) => d.balance > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate));

/** The first thing wrong with a leave request, or null. The server checks everything again. */
export function leaveProblem(f: { leaveTypeId: number | null; fromDate: string | null; toDate: string | null; reason: string }): string | null {
  if (!f.leaveTypeId) return 'Choose the type of leave.';
  if (!f.fromDate || !f.toDate) return 'Choose the dates.';
  if (f.toDate < f.fromDate) return 'The end date cannot be before the start date.';
  if (!f.reason.trim()) return 'Enter a reason.';
  return null;
}
