// Pure rules of examinations (unit-tested), the same as the web's. The server is the authority.
import type { Band, CellStatus, Entry, EntryState, Grid, GridCell, Remark, ScaleKind, SaveTerm } from '../../../api/adminExams';

export const STATUS_LABEL: Record<CellStatus, string> = { NOT_STARTED: 'Not started', DRAFT: 'Draft', SUBMITTED: 'Submitted', ACCEPTED: 'Accepted' };
export const RESULT_LABEL = { PASS: 'Passed', FAIL: 'Failed', INCOMPLETE: 'Incomplete' };
export const DECISIONS = [{ value: '', label: 'Not decided' }, { value: 'PROMOTED', label: 'Promoted' }, { value: 'NOT_PROMOTED', label: 'Not promoted' }, { value: 'DETAINED', label: 'Detained' }];

/** The distinct choices a picker offers, in the order the rows list them. */
export function distinct<T>(rows: T[], key: (r: T) => string | number): T[] {
  const seen = new Set<string | number>();
  return rows.filter((r) => (seen.has(key(r)) ? false : (seen.add(key(r)), true)));
}

/** The same even split of an academic year into terms that the server uses by default. */
export function splitYear(start: string, end: string, count: number) {
  const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  const s = utc(start);
  const days = Math.round((utc(end) - s) / 86_400_000) + 1;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return Array.from({ length: count }, (_, i) => ({
    startDate: iso(s + Math.floor((days * i) / count) * 86_400_000),
    endDate: i === count - 1 ? end : iso(s + (Math.floor((days * (i + 1)) / count) - 1) * 86_400_000),
  }));
}

export interface BandRow { code: string; label: string; min: string; fail: boolean }
export function scaleProblem(name: string, kind: ScaleKind, rows: BandRow[]): string | null {
  if (!name.trim()) return 'Give the scale a name.';
  if (!rows.length) return 'Add at least one grade.';
  if (rows.some((r) => !r.code.trim() || !r.label.trim())) return 'Every grade needs a code and a label.';
  if (new Set(rows.map((r) => r.code.trim().toUpperCase())).size !== rows.length) return 'Grade codes must be different from each other.';
  if (kind === 'PERCENT_BANDS') {
    const mins = rows.map((r) => (r.min.trim() === '' ? NaN : Number(r.min)));
    if (mins.some((m) => Number.isNaN(m) || m < 0 || m > 100)) return 'Every grade needs a starting percentage between 0 and 100.';
    if (!mins.includes(0)) return 'The lowest grade must start at 0%.';
    if (new Set(mins).size !== mins.length) return 'Two grades start at the same percentage.';
  }
  return null;
}
export const toBands = (kind: ScaleKind, rows: BandRow[]): Band[] =>
  rows.map((r) => ({ gradeCode: r.code.trim(), label: r.label.trim(), minPercent: kind === 'PERCENT_BANDS' ? Number(r.min) : null, isFail: r.fail }));

export interface TermRow { termId: number | null; name: string; start: string | null; end: string | null; weight: string; exams: { examId: number | null; name: string; max: string; weight: string }[] }
export function termsProblem(terms: TermRow[], weighted: boolean): string | null {
  if (!terms.length) return 'Add a term.';
  for (const t of terms) {
    if (!t.name.trim()) return 'Every term needs a name.';
    if (!t.start || !t.end) return `${t.name}: choose the dates.`;
    if (t.end < t.start) return `${t.name}: the end date is before the start date.`;
    if (weighted && !(Number(t.weight) > 0)) return `${t.name}: give the term a weight.`;
    if (!t.exams.length || t.exams.some((e) => !e.name.trim() || !(Number(e.max) > 0) || (e.weight !== '' && !(Number(e.weight) > 0)))) return `${t.name}: every exam needs a name and maximum marks.`;
  }
  for (let i = 1; i < terms.length; i++)
    if (terms[i].start! <= terms[i - 1].end!) return `${terms[i].name} starts before ${terms[i - 1].name} ends. Terms can't overlap and must be in date order.`;
  return null;
}
export const toTerms = (terms: TermRow[], weighted: boolean): SaveTerm[] =>
  terms.map((t) => ({
    termId: t.termId, name: t.name.trim(), startDate: t.start!, endDate: t.end!, yearWeight: weighted ? Number(t.weight) : null,
    exams: t.exams.map((e) => ({ examId: e.examId, name: e.name.trim(), defaultMaxMarks: Number(e.max), weightPoints: e.weight === '' ? null : Number(e.weight) })),
  }));
export const termTotal = (t: TermRow) => Math.round(t.exams.reduce((a, e) => a + (Number(e.weight || e.max) || 0), 0) * 100) / 100;

export const parseSkills = (text: string) => text.split(',').map((x) => x.trim()).filter(Boolean);
export function skillsProblem(rows: { name: string; text: string }[]): string | null {
  for (const r of rows) {
    const list = parseSkills(r.text);
    if (list.length > 10) return `${r.name}: at most 10 skills.`;
    if (new Set(list.map((x) => x.toLowerCase())).size !== list.length) return `${r.name}: skill names must be different.`;
    if (list.some((x) => x.length > 60)) return `${r.name}: a skill name can be at most 60 characters.`;
  }
  return null;
}

// ---- the marks grid: the saved value with the unsaved edit laid over it
export interface CellEdit { state: EntryState | 'NONE'; marks: string; gradeCode: string }
export const cellKey = (studentId: string, skillId?: number | null) => `${studentId}|${skillId ?? ''}`;
export function cellView(edits: Record<string, CellEdit>, studentId: string, c: GridCell): { state: EntryState | 'NONE' | null; marks: string; gradeCode: string } {
  return edits[cellKey(studentId, c.skillId)] ?? { state: c.state ?? null, marks: c.marks != null ? String(c.marks) : '', gradeCode: c.gradeCode ?? '' };
}
export function badMarks(text: string, max: number) {
  const t = text.trim();
  return t !== '' && (!/^\d+(\.\d{1,2})?$/.test(t) || Number(t) > max);
}
export function progress(grid: Grid, edits: Record<string, CellEdit>) {
  let done = 0;
  let total = 0;
  for (const s of grid.students.filter((x) => x.onRoster))
    for (const c of s.cells) {
      total++;
      const e = edits[cellKey(s.studentId, c.skillId)];
      const has = e ? e.state === 'ABSENT' || e.state === 'EXEMPT' || (e.state !== 'NONE' && (grid.entryMode === 'MARKS' ? e.marks.trim() !== '' : e.gradeCode !== '')) : !!c.state;
      if (has) done++;
    }
  return { done, total };
}
/** The edits as the entries the API takes. A cell that was emptied is cleared (NONE). */
export function editsToEntries(grid: Grid, edits: Record<string, CellEdit>): Entry[] {
  const out: Entry[] = [];
  for (const s of grid.students.filter((x) => x.onRoster))
    for (const c of s.cells) {
      const e = edits[cellKey(s.studentId, c.skillId)];
      if (!e) continue;
      const base = { studentId: s.studentId, ...(c.skillId != null ? { skillId: c.skillId } : {}) };
      if (e.state === 'ABSENT' || e.state === 'EXEMPT') out.push({ ...base, state: e.state });
      else if (grid.entryMode === 'MARKS') out.push(e.marks.trim() === '' ? { ...base, state: 'NONE' } : { ...base, state: 'ENTERED', marks: Number(e.marks) });
      else out.push(e.gradeCode === '' ? { ...base, state: 'NONE' } : { ...base, state: 'ENTERED', gradeCode: e.gradeCode });
    }
  return out;
}
/** One entry per student with a changed remark or "to improve". The remark always goes (blank clears it); the improvement only when it was edited. */
export function remarkEntries(grid: Grid, remarks: Record<string, string>, improve: Record<string, string>): Remark[] {
  return [...new Set([...Object.keys(remarks), ...Object.keys(improve)])].map((studentId) => ({
    studentId,
    remark: remarks[studentId] ?? grid.students.find((s) => s.studentId === studentId)?.remark ?? '',
    ...(studentId in improve ? { improvement: improve[studentId] } : {}),
  }));
}

export const HEX = /^#[0-9A-Fa-f]{6}$/;
