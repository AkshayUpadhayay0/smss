export interface MarkRow { studentId: string; name: string; roll: string; marks: string; absent: boolean }

const twoDecimals = (text: string) => /^\d+(\.\d{1,2})?$/.test(text.trim());

/** A row is wrong when the student is not absent and the mark is missing, not a number, or above the maximum. */
export const markInvalid = (r: MarkRow, max: number) => !r.absent && (!twoDecimals(r.marks) || (max > 0 && Number(r.marks) > max));

export function testProblem(title: string, maxMarks: string, rows: readonly MarkRow[]): string | null {
  if (!title.trim()) return 'Enter a title.';
  const max = Number(maxMarks);
  if (!twoDecimals(maxMarks) || max < 0.01 || max > 9999.99) return 'Maximum marks: a number from 0.01 to 9999.99.';
  if (!rows.length) return 'This section has no students to mark.';
  const bad = rows.filter((r) => markInvalid(r, max)).length;
  return bad ? `${bad} student(s) need marks between 0 and ${max}, or an Absent tick.` : null;
}

export const markList = (rows: readonly MarkRow[]) => rows.map((r) => ({ studentId: r.studentId, isAbsent: r.absent, obtainedMarks: r.absent ? null : Number(r.marks) }));

export function periodProblem(isBreak: boolean, number: string, label: string, start: string, end: string): string | null {
  if (isBreak && !label.trim()) return 'Name the break.';
  if (!isBreak && !/^[1-9]\d?$/.test(number.trim())) return 'Enter the period number.';
  if (!start || !end) return 'Choose the start and end time.';
  return start < end ? null : 'The end time must be after the start time.';
}
