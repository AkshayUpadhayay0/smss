/**
 * Academic-year naming and the registration-year rules. These mirror the server (`AcademicYearRules`), which is the authority: the server derives the name
 * from the dates and refuses anything else, so the web only previews it. Dates are `yyyy-MM-dd` strings (they compare correctly as text).
 */

export const MIN_YEAR_DAYS = 300;
export const MAX_YEAR_DAYS = 400;

const parse = (d: string): Date => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, day));
};
const iso = (y: number, m: number, d: number): string => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const yearOf = (d: string): number => Number(d.slice(0, 4));

/** "2026-27" when the dates span two calendar years, "2027" inside one, null when they span more than two (or are not dates). */
export function academicYearName(start: string, end: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return null;
  const s = yearOf(start);
  const e = yearOf(end);
  if (e === s) return String(s);
  if (e === s + 1) return `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
  return null;
}

/** 1 April of the start year to 31 March of the next. */
export function defaultYearDates(startYear: number): { startDate: string; endDate: string } {
  return { startDate: iso(startYear, 4, 1), endDate: iso(startYear + 1, 3, 31) };
}

export interface RegistrationYearCheck {
  /** The server's name for these dates, when they are valid. */
  name: string | null;
  /** A reason the year cannot be used (blocks the form). */
  error: string | null;
  /** Something to know that does not block (today is not inside the year). */
  warning: string | null;
}

/** `today` is `yyyy-MM-dd`. */
export function checkRegistrationYear(startYear: number | null, startDate: string, endDate: string, today: string): RegistrationYearCheck {
  const fail = (error: string): RegistrationYearCheck => ({ name: null, error, warning: null });
  const thisYear = yearOf(today);
  if (startYear === null || !Number.isInteger(startYear)) return fail('Enter the start year of the current academic year.');
  if (startYear < thisYear - 1 || startYear > thisYear + 1) return fail(`The start year must be between ${thisYear - 1} and ${thisYear + 1}.`);
  if (!startDate || !endDate) return fail('Enter the start and end dates.');
  if (yearOf(startDate) !== startYear) return fail('The start date must fall in the start year.');
  if (endDate <= startDate) return fail('The end date must be after the start date.');
  const days = Math.round((parse(endDate).getTime() - parse(startDate).getTime()) / 86_400_000) + 1;
  if (days < MIN_YEAR_DAYS || days > MAX_YEAR_DAYS) return fail(`An academic year must be between ${MIN_YEAR_DAYS} and ${MAX_YEAR_DAYS} days long (this one is ${days}).`);
  const name = academicYearName(startDate, endDate);
  if (name === null) return fail('An academic year can span at most two calendar years.');
  const warning = today < startDate || today > endDate ? `Today is not inside ${name} (${startDate} to ${endDate}). The school will still be registered with it as its current year.` : null;
  return { name, error: null, warning };
}

/**
 * The year that covers `today` (the school's current one first when several do), or null. This is what the server used to assume for the timetable's
 * subject / teacher choices when no year was sent; the homework and class-test forms now say it themselves.
 */
export function yearCoveringToday<T extends { startDate: string; endDate: string; isCurrent: boolean }>(years: readonly T[], today: string = localToday()): T | null {
  const covering = years.filter((y) => !!y.startDate && !!y.endDate && y.startDate.slice(0, 10) <= today && y.endDate.slice(0, 10) >= today);
  return covering.find((y) => y.isCurrent) ?? [...covering].sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? null;
}

/** Today as `yyyy-MM-dd` in the browser's local time (the school's day). */
export function localToday(now: Date = new Date()): string {
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}
