// The one year rule, as the student screens read it. The SERVER decides the year and writes the message; the app only shows it.
import type { StudentYear } from '../../api/student';

export type YearScreen = 'home' | 'homework' | 'marks' | 'timetable' | 'attendance' | 'bus';

/** Screens that only make sense in the current year show the message INSTEAD of their content. */
const CURRENT_ONLY: readonly YearScreen[] = ['homework', 'timetable', 'bus'];

/** The line a screen shows: the server's banner, or the name of the year, or nothing when the year is not known. */
export function yearLine(y: StudentYear | undefined): { text: string; warning: boolean } | null {
  if (!y) return null;
  if (y.message) return { text: y.message, warning: true };
  return y.academicYearName ? { text: `Academic year ${y.academicYearName}`, warning: false } : null;
}

export function isBlocked(screen: YearScreen, y: StudentYear | undefined): boolean {
  return CURRENT_ONLY.includes(screen) && y?.isCurrent === false;
}
