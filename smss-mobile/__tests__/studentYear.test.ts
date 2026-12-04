const mockRequest = jest.fn().mockResolvedValue({ isCurrent: true });
jest.mock('../src/api/index', () => ({ api: { request: (...a: unknown[]) => mockRequest(...a) } }));

import { tabNotice } from '../src/features/family/rules';
import { getStudentYear } from '../src/api/student';
import { isBlocked, yearLine } from '../src/features/student/year';

const MSG = 'Not enrolled in 2027-28 yet; showing 2026-27.';
const behind = { academicYearName: '2026-27', currentYearName: '2027-28', isCurrent: false, message: MSG };
const current = { academicYearName: '2026-27', currentYearName: '2026-27', isCurrent: true, message: null };

describe('the one year rule on the student screens', () => {
  it('reads the year from the caller-only endpoint', async () => {
    await getStudentYear();
    expect(mockRequest).toHaveBeenCalledWith('/api/Student/me/year');
  });

  it('names the current year, and shows the server message when the student is not in it', () => {
    expect(yearLine(current)).toEqual({ text: 'Academic year 2026-27', warning: false });
    expect(yearLine(behind)).toEqual({ text: MSG, warning: true });
    expect(yearLine(undefined)).toBeNull();
  });

  it.each(['homework', 'timetable', 'bus'] as const)('%s shows only the message outside the current year', (screen) => {
    expect(isBlocked(screen, behind)).toBe(true);
    expect(isBlocked(screen, current)).toBe(false);
    expect(isBlocked(screen, undefined)).toBe(false);
  });

  it.each(['home', 'marks', 'attendance'] as const)('%s keeps its content, labelled', (screen) => {
    expect(isBlocked(screen, behind)).toBe(false);
  });
});

describe('the parent child screen', () => {
  it('replaces only the homework and timetable tabs with the message', () => {
    expect(tabNotice('homework', { yearNotice: MSG })).toBe(MSG);
    expect(tabNotice('timetable', { yearNotice: MSG })).toBe(MSG);
    expect(tabNotice('fees', { yearNotice: MSG })).toBeNull();
    expect(tabNotice('homework', { yearNotice: null })).toBeNull();
  });
});
