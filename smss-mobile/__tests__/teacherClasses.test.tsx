import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import MarkAttendanceRoute from '../app/(teacher)/mark-attendance/[sectionId]';
import LeaveRoute from '../app/(teacher)/class/[sectionId]/leave';
import { ClassReport } from '../src/features/teacher/ClassReport';
import { ClassScreen } from '../src/features/teacher/ClassScreen';
import { ClassStudents } from '../src/features/teacher/ClassStudents';
import { TeacherHome } from '../src/features/teacher/HomeScreen';

// The real screens, rendered against a fake API. The point: after switching class, nothing of the previous one may stay on screen,
// not even while the new class is still loading; and "My Classes" counts only the teacher's own classes.

// react-test-renderer ships no types and is used only here
interface Node {
  props: Record<string, any>;
}
interface Renderer {
  toJSON(): unknown;
  update(element: ReactElement): void;
  unmount(): void;
  root: { findAll(match: (node: Node) => boolean): Node[] };
}
const { act, create } = require('react-test-renderer') as { act(run: () => unknown): Promise<void>; create(element: ReactElement): Renderer };

let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, navigate: mockPush, back: jest.fn() }),
  useLocalSearchParams: () => mockParams,
  Redirect: () => null,
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
jest.mock('../src/features/lock/queries', () => ({ useIsOpen: () => () => true }));
jest.mock('../src/components/HomeHeader', () => ({ HomeHeader: () => null }));
jest.mock('../src/components/Icon', () => ({ Icon: () => null }));
jest.mock('../src/lib/attachments', () => ({ openAttendanceReportPdf: jest.fn() }));

type Handler = (query: Record<string, any>) => unknown;
let mockRoutes: Record<string, Handler> = {};
const mockCalls: string[] = [];
/** A request with no answer yet: the screen stays in its loading state. */
const pending = new Promise(() => {});
jest.mock('../src/api/index', () => ({
  api: {
    request: (path: string, options?: { query?: Record<string, any> }) => {
      const query = options?.query ?? {};
      mockCalls.push(query.sectionId === undefined ? path : `${path}?sectionId=${query.sectionId}`);
      return Promise.resolve(mockRoutes[path] ? mockRoutes[path](query) : new Promise(() => {}));
    },
  },
}));

const SECTION_A = { classId: 50, className: 'Class 5', sectionId: 1, sectionName: 'A' };
const SECTION_B = { classId: 60, className: 'Class 6', sectionId: 2, sectionName: 'B' };

const dashboard = (classes: (typeof SECTION_A)[]) => ({
  today: '2026-12-11',
  profile: { employeeId: 'E1', fullName: 'T One', designationName: 'Teacher', departmentName: 'Academics' },
  academicYearId: 41,
  classTeacherOf: classes,
  subjectsTaught: [],
  totalStudents: classes.length ? 55 : null,
  feePending: classes.length ? 4 : null,
  presentToday: null,
  absentToday: null,
  notMarkedYet: false,
  unmarkedSections: 0,
  partsUnavailable: [],
});

const leave = (leaveRequestId: number, sectionId: number, studentName: string, status = 'Pending') => ({
  leaveRequestId, sectionId, studentName, status, studentId: `S${leaveRequestId}`, leaveTypeName: 'Sick', fromDate: '2026-12-14', toDate: '2026-12-14', days: 1,
  reason: `reason of ${studentName}`, decidedByName: null, decisionReason: null, className: 'Class', sectionName: 'X',
});
// what a School Admin who is also a Teacher gets: the whole school's queue, section 9 is nobody's here
const SCHOOL_LEAVE = [leave(1, 1, 'Asha Alpha'), leave(2, 2, 'Bina Beta'), leave(3, 2, 'Bala Beta'), leave(4, 9, 'Other One'), leave(5, 9, 'Other Two')];

const roster = (sectionId: number, name: string) => ({
  sectionId, className: sectionId === 1 ? 'Class 5' : 'Class 6', sectionName: sectionId === 1 ? 'A' : 'B', academicYearId: 41, date: '2026-12-11', isToday: true,
  rosterCount: 1, markedCount: 1, isMarked: true, canSubmit: true,
  statuses: [{ attendanceStatusId: 1, statusCode: 'PRESENT', statusName: 'Present' }, { attendanceStatusId: 2, statusCode: 'ABSENT', statusName: 'Absent' }],
  students: [{ studentId: `S${sectionId}`, fullName: name, rollNumber: '1', attendanceStatusId: 1, statusCode: 'PRESENT', onRoster: true }],
});

const report = (name: string) => ({
  sectionId: 0,
  students: [{ studentId: name, fullName: name, rollNumber: '1', presentDays: 7, absentDays: 1, notMarkedDays: 0, percentage: 87.5, belowThreshold: false }],
  summary: { studentCount: 1, averagePercentage: 87.5, studentsBelowThreshold: 0, thresholdPercentage: 75, workingDays: 8, daysNotMarked: 0 },
});

let client: QueryClient;
let view: Renderer;

const wrap = (element: ReactElement) => <QueryClientProvider client={client}>{element}</QueryClientProvider>;
/** Lets the queries resolve and the screen settle. */
async function settle() {
  for (let i = 0; i < 6; i++) await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}
async function show(element: ReactElement) {
  await act(() => {
    view = create(wrap(element));
  });
  await settle();
}
async function switchTo(element: ReactElement) {
  await act(() => view.update(wrap(element)));
  await settle();
}
function text(): string {
  const out: string[] = [];
  const walk = (node: any) => {
    if (typeof node === 'string') out.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node) walk(node.children);
  };
  walk(view.toJSON());
  return out.join('');
}
const labelled = (label: string) => view.root.findAll((n) => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];
async function press(label: string) {
  const node = labelled(label);
  expect(node).toBeDefined();
  await act(() => node.props.onPress());
  await settle();
}

jest.setTimeout(20_000); // the first render also pays for transforming the app

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  mockRoutes = { '/api/TeacherDashboard': () => dashboard([SECTION_A, SECTION_B]) };
  mockCalls.length = 0;
  mockParams = {};
  mockPush.mockClear();
});
afterEach(async () => {
  await act(() => view.unmount());
  client.clear();
});

/** The segmented control's tabs, in order (they carry a role, not a label). */
const tabs = () => view.root.findAll((n) => n.props.accessibilityRole === 'tab' && typeof n.props.onPress === 'function');

describe('switching class leaves nothing of the previous one on screen', () => {
  it('class screen: counts and marked-today of the first class are gone while the second loads', async () => {
    mockRoutes['/api/Attendance/section/1'] = () => roster(1, 'Asha Alpha');
    mockRoutes['/api/StudentLeave'] = () => SCHOOL_LEAVE;
    await show(<ClassScreen sectionId={1} />);
    expect(text()).toContain('Class 5 · A');
    expect(text()).toContain('Today: 1 present · 0 absent');
    expect(text()).toContain('1 request waiting for you');

    await switchTo(<ClassScreen sectionId={2} />);
    expect(text()).toContain('Class 6 · B');
    expect(text()).not.toContain('Class 5');
    expect(text()).not.toContain('Today:');
    expect(text()).not.toContain('Marked today');
    expect(text()).toContain('2 requests waiting for you');
  });

  it('report: the chosen month and the first class\'s rows do not carry over', async () => {
    mockRoutes['/api/Attendance/report/options'] = () => ({ years: [{ academicYearId: 41, startDate: '2026-04-01', endDate: '2027-03-31' }] });
    mockRoutes['/api/Attendance/report/monthly'] = (q) => (q.sectionId === 1 ? report('Asha Alpha') : pending);
    await show(<ClassReport sectionId={1} />);
    await press('Previous month');
    expect(text()).toContain('November 2026');
    expect(text()).toContain('Asha Alpha');

    await switchTo(<ClassReport sectionId={2} />);
    expect(text()).toContain('Class 6 · B');
    expect(text()).toContain('December 2026');
    expect(text()).not.toContain('Asha Alpha');
    expect(text()).not.toContain('87.5%');
    expect(labelled('Next month').props.disabled).toBe(true); // never past the server's today
  });

  it('students: only the chosen class\'s students, and none of the subject-only sections', async () => {
    const student = (name: string) => ({ studentId: name, fullName: name, rollNumber: '1', genderName: 'Female', statusName: 'Active' });
    mockRoutes['/api/Student/my-class'] = () => ({
      academicYearId: 41, academicYearName: '2026-27',
      sections: [
        { sectionId: 1, isClassTeacher: true, students: [student('Asha Alpha')] },
        { sectionId: 2, isClassTeacher: true, students: [student('Bina Beta')] },
      ],
    });
    await show(<ClassStudents sectionId={1} />);
    expect(text()).toContain('Asha Alpha');
    expect(text()).not.toContain('Bina Beta');

    await switchTo(<ClassStudents sectionId={2} />);
    expect(text()).toContain('Bina Beta');
    expect(text()).not.toContain('Asha Alpha');
  });

  it('leave: the chosen tab and the first class\'s requests do not carry over', async () => {
    mockRoutes['/api/StudentLeave'] = (q) => (q.sectionId === 1 ? [leave(1, 1, 'Asha Alpha'), leave(7, 1, 'Anu Alpha', 'Approved')] : pending);
    mockParams = { sectionId: '1' };
    await show(<LeaveRoute />);
    await act(() => tabs()[1].props.onPress()); // Decided
    await settle();
    expect(text()).toContain('Anu Alpha');

    mockParams = { sectionId: '2' };
    await switchTo(<LeaveRoute />);
    expect(text()).toContain('Class 6 · B');
    expect(tabs()[0].props.accessibilityState.selected).toBe(true); // back on Pending
    expect(text()).not.toContain('Alpha');
    expect(mockCalls).toContain('/api/StudentLeave?sectionId=2');
  });

  it('mark attendance: the first class\'s roster and marks are gone while the second loads', async () => {
    mockRoutes['/api/Attendance/section/1'] = () => roster(1, 'Asha Alpha');
    mockParams = { sectionId: '1' };
    await show(<MarkAttendanceRoute />);
    expect(text()).toContain('Asha Alpha');

    mockParams = { sectionId: '2' };
    await switchTo(<MarkAttendanceRoute />);
    expect(text()).not.toContain('Asha Alpha');
    expect(text()).not.toContain('Class 5');
    expect(labelled('Submit attendance')).toBeUndefined();
  });

  it('a section that is not the teacher\'s own class does not open, and nothing is asked about it', async () => {
    await show(<ClassStudents sectionId={9} />);
    expect(text()).toContain('This is not one of your classes');
    expect(mockCalls).toEqual(['/api/TeacherDashboard']);
  });
});

describe('Home', () => {
  const mySections = () => ({
    today: '2026-12-11', academicYearId: 41, academicYearName: '2026-27',
    // a School Admin's answer: every section of the school
    sections: [
      { ...SECTION_A, rosterCount: 30, markedToday: true },
      { ...SECTION_B, rosterCount: 25, markedToday: false },
      { classId: 90, className: 'Class 9', sectionId: 9, sectionName: 'C', rosterCount: 40, markedToday: false },
    ],
  });

  beforeEach(() => {
    mockRoutes['/api/StudentLeave'] = () => SCHOOL_LEAVE;
    mockRoutes['/api/Attendance/my-sections'] = mySections;
    mockRoutes['/api/Timetable/my'] = () => ({ academicYearId: 41, academicYearName: '2026-27', rows: [] });
  });

  it('several classes: "My Classes" with each one\'s own counts, only for classTeacherOf, and tiles that say they are totals', async () => {
    await show(<TeacherHome />);
    expect(text()).toContain('My Classes');
    expect(labelled('Class 5 · A, 30 students, marked today, 1 leave pending')).toBeDefined();
    expect(labelled('Class 6 · B, 25 students, not marked today, 2 leave pending')).toBeDefined();
    expect(text()).not.toContain('Class 9');
    expect(text()).toContain('Students in all 2 classes');
    expect(text()).toContain('Fees pending in all 2 classes');
    expect(text()).not.toContain('Students in your class');

    await press('Class 6 · B, 25 students, not marked today, 2 leave pending');
    expect(mockPush).toHaveBeenLastCalledWith('/(teacher)/class/2');
  });

  it('one class: no list, its actions are on Home, and Attendance goes straight to that class', async () => {
    mockRoutes['/api/TeacherDashboard'] = () => dashboard([SECTION_A]);
    mockRoutes['/api/Attendance/section/1'] = () => roster(1, 'Asha Alpha');
    await show(<TeacherHome />);
    expect(text()).not.toContain('My Classes');
    expect(text()).toContain('Students in your class');
    expect(text()).toContain('1 request waiting for you');
    expect(text()).toContain('Attendance report');

    await press("Update today's attendance");
    expect(mockPush).toHaveBeenLastCalledWith('/(teacher)/mark-attendance/1');
  });

  it('no class: says so', async () => {
    mockRoutes['/api/TeacherDashboard'] = () => dashboard([]);
    await show(<TeacherHome />);
    expect(text()).toContain('You are not a class teacher');
    expect(text()).not.toContain('My Classes');
    expect(mockCalls).not.toContain('/api/StudentLeave');
  });
});
