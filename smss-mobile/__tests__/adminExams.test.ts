import type { Grid } from '../src/api/adminExams';
import { toApiError } from '../src/api/errors';
import { badMarks, editsToEntries, progress, remarkEntries, scaleProblem, splitYear, termsProblem, toTerms, type TermRow } from '../src/features/admin/exams/rules';

const grid = {
  entryMode: 'MARKS',
  students: [
    { studentId: 'a', onRoster: true, remark: 'Good', cells: [{ state: 'ENTERED', marks: 8 }] },
    { studentId: 'b', onRoster: true, cells: [{}] },
    { studentId: 'c', onRoster: false, cells: [{}] },
  ],
} as unknown as Grid;

it('counts and sends only what the roster has, clearing an emptied cell', () => {
  expect(progress(grid, {})).toEqual({ done: 1, total: 2 });
  const edits = { 'a|': { state: 'ENTERED' as const, marks: '', gradeCode: '' }, 'b|': { state: 'ABSENT' as const, marks: '', gradeCode: '' }, 'c|': { state: 'ENTERED' as const, marks: '3', gradeCode: '' } };
  expect(progress(grid, edits)).toEqual({ done: 1, total: 2 });
  expect(editsToEntries(grid, edits)).toEqual([{ studentId: 'a', state: 'NONE' }, { studentId: 'b', state: 'ABSENT' }]);
});

it('keeps the saved remark when only "to improve" changed', () => {
  expect(remarkEntries(grid, {}, { a: 'Spelling' })).toEqual([{ studentId: 'a', remark: 'Good', improvement: 'Spelling' }]);
});

it('refuses marks over the maximum or with three decimals', () => {
  expect(badMarks('10', 10)).toBe(false);
  for (const bad of ['11', '1.234', 'x', '-1']) expect(badMarks(bad, 10)).toBe(true);
});

it('wants a percentage scale to start at 0', () => {
  const rows = [{ code: 'A', label: 'A', min: '50', fail: false }];
  expect(scaleProblem('S', 'PERCENT_BANDS', rows)).toMatch('start at 0');
  expect(scaleProblem('S', 'RATING', rows)).toBeNull();
});

it('keeps terms in order and leaves blank points to the server', () => {
  const t = (name: string, start: string, end: string): TermRow => ({ termId: null, name, start, end, weight: '', exams: [{ examId: null, name: 'E', max: '80', weight: '' }] });
  expect(termsProblem([t('T1', '2026-04-01', '2026-09-30'), t('T2', '2026-09-30', '2027-03-31')], false)).toMatch('overlap');
  expect(termsProblem([t('T1', '2026-04-01', '2026-09-30')], true)).toMatch('weight');
  expect(toTerms([t('T1', '2026-04-01', '2026-09-30')], false)[0].exams[0].weightPoints).toBeNull();
});

it('splits a year into terms that end on its last day', () => {
  const [a, b] = splitYear('2026-04-01', '2027-03-31', 2);
  expect(a.startDate).toBe('2026-04-01');
  expect(b.endDate).toBe('2027-03-31');
  expect(a.endDate < b.startDate).toBe(true);
});

it('keeps the details of a refusal that asks for confirmation', () => {
  expect(toApiError(409, { message: 'Confirm', data: { needsConfirmation: true } }).data).toEqual({ needsConfirmation: true });
});
