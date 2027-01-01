import { resolveRole } from '../src/auth/roles';
import { cardChip, chipLabel, classLabel, lastThirtyDays, passwordProblem, readOnlyBanner, rupees, unreadBadge } from '../src/features/family/rules';
import { toDashboard, toStudentYear } from '../src/features/family/adapt';
import { pagePath } from '../src/features/student/source';
import { FORGOT_PATH, webPageUrl } from '../src/lib/webLinks';

jest.mock('expo-router', () => ({ useRouter: () => ({}) }));
const mockRequest = jest.fn().mockResolvedValue({ count: 3 });
jest.mock('../src/api/index', () => ({ api: { request: (...a: unknown[]) => mockRequest(...a) } }));

import * as family from '../src/api/family';

describe('family api module', () => {
  beforeEach(() => mockRequest.mockClear());

  it('only ever reads /api/Family and never passes a method (GET) or a body', async () => {
    await family.getChildren();
    await family.getProfile('S 1');
    await family.getAttendance('S1', '2026-11-01', '2026-11-30');
    await family.getHomework('S1');
    await family.getTimetable('S1');
    await family.getExamSchedule('S1');
    await family.getReportCards('S1');
    await family.getFees('S1');
    await family.getReceipt('S1', 9);
    await family.getLeave('S1');
    await family.getNotices();
    await family.getUnreadNotices();
    await family.getNotice(4);
    await family.getCalendar('2026-11-01', '2026-11-30');
    expect(mockRequest.mock.calls.length).toBe(14);
    for (const [path, opts] of mockRequest.mock.calls) {
      expect(path).toMatch(/^\/api\/Family\//);
      expect(opts?.method).toBeUndefined();
      expect(opts?.body).toBeUndefined();
    }
  });

  it('encodes the child id in the path and builds the report-card pdf path under the child', () => {
    expect(family.reportCardPdfPath('A/B', 5)).toBe('/api/Family/children/A%2FB/report-cards/5/pdf');
  });

  it('unread count returns the number', async () => {
    await expect(family.getUnreadNotices()).resolves.toBe(3);
  });
});

describe('guardian role', () => {
  it('maps Guardian to GUARDIAN and never to a staff or student app', () => {
    expect(resolveRole(['Guardian'])).toBe('GUARDIAN');
    expect(resolveRole(['Student', 'Guardian'])).toBe('STUDENT');
  });
});

describe('family rules', () => {
  it('words the chips and the read-only banner', () => {
    expect(chipLabel('PASSED_OUT')).toBe('Passed out');
    expect(chipLabel('LEFT')).toBe('Left the school');
    expect(chipLabel('TRANSFERRED_OUT')).toBe('Transferred out');
    expect(readOnlyBanner(null)).toBeNull();
    expect(readOnlyBanner('LEFT')).toContain('read-only');
    expect(readOnlyBanner('PENDING_PROMOTION')).toContain('not been moved');
  });
  it('labels class and card chip', () => {
    expect(classLabel({ className: 'Class 5', sectionName: 'A' })).toBe('Class 5 – A');
    expect(classLabel({ className: null, sectionName: null })).toBe('Not in a class');
    const base = { studentId: 's', fullName: 'n', admissionNumber: '1', statusName: 'Active', academicYearName: null, className: null, sectionName: null, rollNumber: null, readOnly: false, feeDueNow: 0 };
    expect(cardChip({ ...base, chipState: null, attendanceToday: 'Absent' }).tone).toBe('danger');
    expect(cardChip({ ...base, chipState: null, attendanceToday: null }).label).toBe('Today: not marked yet');
    expect(cardChip({ ...base, chipState: 'LEFT', attendanceToday: 'Present' }).label).toBe('Left the school');
  });
  it('formats money, badge and windows', () => {
    expect(rupees(1500)).toBe('₹1,500');
    expect(unreadBadge(0)).toBeUndefined();
    expect(unreadBadge(undefined)).toBeUndefined();
    expect(unreadBadge(7)).toBe('7');
    expect(unreadBadge(150)).toBe('99+');
    expect(lastThirtyDays(new Date(2026, 10, 26))).toEqual({ from: '2026-10-28', to: '2026-11-26' });
  });
  it('checks the change-password form', () => {
    expect(passwordProblem('', 'abcdefgh', 'abcdefgh')).toContain('current');
    expect(passwordProblem('old', 'short', 'short')).toContain('at least 8');
    expect(passwordProblem('oldpassword', 'oldpassword', 'oldpassword')).toContain('different');
    expect(passwordProblem('oldpassword', 'newpassword', 'other')).toContain('do not match');
    expect(passwordProblem('oldpassword', 'newpassword', 'newpassword')).toBeNull();
  });
});

describe('web links', () => {
  it('uses the https origin of the privacy policy address', () => {
    expect(webPageUrl('https://smss-erp.digital/privacy-policy', FORGOT_PATH)).toBe('https://smss-erp.digital/parent/forgot');
  });
  it('is hidden when not configured, not https, or not a url', () => {
    expect(webPageUrl(null, FORGOT_PATH)).toBeNull();
    expect(webPageUrl('http://x.test/p', FORGOT_PATH)).toBeNull();
    expect(webPageUrl('not a url', FORGOT_PATH)).toBeNull();
  });
});

describe('the student screens reading a child', () => {
  const child = { studentId: 'S1', fullName: 'Aarav J', admissionNumber: 'A1', statusName: 'Active', academicYearName: '2026-27', className: 'Class 1', sectionName: 'A', rollNumber: '1', chipState: null, readOnly: false, attendanceToday: null, feeDueNow: 0 };
  const grid = {
    days: [{ dayOfWeek: 5, name: 'Friday' }],
    entryCount: 1,
    rows: [{ period: { periodId: 1, periodNumber: 1, startTime: '08:00:00', endTime: '08:45:00' }, cells: [{ dayOfWeek: 5, entry: { subjectName: 'English', employeeName: null, roomNo: null } }] }],
  };

  it('builds the home from the parent answers; a part that failed is left out', () => {
    const d = toDashboard(child, '2027-01-01', null, grid, []);
    expect(d.attendance).toBeNull();
    expect(d.todayClasses).toMatchObject([{ subjectName: 'English', teacherName: '', status: '' }]);
    expect(toDashboard(child, '2027-01-02', null, grid, []).todayClasses).toEqual([]);
  });

  it('says why a child is not current', () => {
    expect(toStudentYear(child)).toMatchObject({ isCurrent: true, message: null });
    const old = toStudentYear({ ...child, chipState: 'LEFT', yearNotice: 'Not enrolled this year.' });
    expect(old.isCurrent).toBe(false);
    expect(old.message).toContain('read-only');
    expect(old.message).toContain('Not enrolled');
  });

  it('opens child pages under the child, family pages in the family tabs, and a student stays a student', () => {
    expect(pagePath({ studentId: 'S 1' }, 'fees')).toBe('/(family)/child/S%201/fees');
    expect(pagePath({ studentId: 'S1' }, 'marks')).toBe('/(family)/child/S1/(tabs)/marks');
    expect(pagePath({ studentId: null }, 'calendar')).toBe('/(family)/(tabs)/calendar');
    expect(pagePath(null, 'leave')).toBe('/(student)/leave');
  });
});
