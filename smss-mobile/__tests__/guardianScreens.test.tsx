import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { FamilyAccount } from '../src/features/family/AccountScreen';
import { FamilyHome } from '../src/features/family/FamilyHomeScreen';
import { AttendanceScreen } from '../src/features/student/AttendanceScreen';
import { StudentCalendar } from '../src/features/student/CalendarScreen';
import { StudentFees } from '../src/features/student/FeesScreen';
import { StudentHome } from '../src/features/student/HomeScreen';
import { StudentHomework } from '../src/features/student/HomeworkScreen';
import { StudentLeaveScreen } from '../src/features/student/LeaveScreen';
import { StudentMarks } from '../src/features/student/MarksScreen';
import { StudentNotices } from '../src/features/student/NoticesScreen';
import { StudentProfile } from '../src/features/student/ProfileScreen';
import { StudentReportCards } from '../src/features/student/ReportCardsScreen';
import { SourceContext } from '../src/features/student/source';
import { StudentTimetable } from '../src/features/student/TimetableScreen';

// The guardian sees the STUDENT screens. This renders each of them for a guardian and checks that nothing but /api/Family is ever asked for, and nothing written.
const mockCalls: [string, { method?: string; body?: unknown } | undefined][] = [];
const mockAnswers: Record<string, unknown> = {
  '/api/Family/children': {
    children: [{ studentId: 'S1', fullName: 'Aarav Joshi', admissionNumber: 'A1', statusName: 'Active', academicYearName: '2026-27', className: 'Class 1', sectionName: 'A', rollNumber: '1', chipState: null, readOnly: false, attendanceToday: null, feeDueNow: 500 }],
    feeTile: { allPaid: false, totalDueNow: 500, children: [{ studentId: 'S1', fullName: 'Aarav Joshi', dueNow: 500 }] },
  },
  '/api/Family/children/S1/profile': { studentId: 'S1', fullName: 'Aarav Joshi', admissionNumber: 'A1', statusName: 'Active', academicYearName: '2026-27', className: 'Class 1', sectionName: 'A', rollNumber: '1', genderName: 'Male', dateOfBirth: '2020-02-02', bloodGroupName: null, address: null },
  '/api/Family/children/S1/attendance': { from: '2026-12-01', to: '2027-01-01', days: [], summary: { markedDays: 0, byStatus: {}, presentPercentage: null } },
  '/api/Family/children/S1/homework': [],
  '/api/Family/children/S1/timetable': { days: [], rows: [], entryCount: 0 },
  '/api/Family/children/S1/exam-schedule': [],
  '/api/Family/children/S1/report-cards': [],
  '/api/Family/children/S1/fees': { hasFees: true, overallStatus: 'Pending', totalDue: 500, totalPaid: 0, balance: 500, dues: [], payments: [] },
  '/api/Family/children/S1/leave': [],
  '/api/Family/notices': [{ noticeId: 1, title: 'PTM', body: 'Meet', publishedAt: '2026-12-28T11:36:00Z', isRead: false, postedBy: null }],
  '/api/Family/notices/unread-count': { count: 1 },
  '/api/Family/calendar': [],
};
jest.mock('../src/api/index', () => ({
  api: {
    request: (path: string, options?: { method?: string; body?: unknown }) => {
      mockCalls.push([path, options]);
      return path in mockAnswers ? Promise.resolve(mockAnswers[path]) : Promise.reject(new Error(`unexpected ${path}`));
    },
  },
}));
jest.mock('../src/auth/session', () => ({ useSession: () => ({ status: 'signedIn', user: { displayName: 'Joshi Kumar', schoolName: 'Sunrise' }, signOut: jest.fn() }) }));
jest.mock('../src/features/lock/queries', () => ({ useIsOpen: () => () => true }));
jest.mock('../src/components/Icon', () => ({ Icon: () => null }));
jest.mock('../src/lib/attachments', () => ({ openFile: jest.fn(), openHomeworkAttachment: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push() {}, back() {}, replace() {}, navigate() {}, canGoBack: () => true }) }));

const text = (n: unknown): string => {
  if (n == null) return '';
  if (typeof n === 'string') return n;
  if (Array.isArray(n)) return n.map(text).join('');
  const node = n as { props?: { title?: string; label?: string }; children?: unknown };
  return [node.props?.title, node.props?.label, text(node.children)].filter(Boolean).join(' ');
};

const clients: QueryClient[] = [];
async function show(studentId: string | null, screen: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  let r!: renderer.ReactTestRenderer;
  await act(async () => {
    r = renderer.create(
      <QueryClientProvider client={client}>
        <SourceContext.Provider value={{ studentId }}>{screen}</SourceContext.Provider>
      </QueryClientProvider>,
    );
  });
  for (let i = 0; i < 8; i++) await act(async () => new Promise((done) => setTimeout(done, 0)));
  const shown = text(r.toJSON());
  act(() => r.unmount());
  return shown;
}
afterAll(() => clients.forEach((c) => c.clear()));

it('every guardian screen reads only /api/Family, writes nothing, and shows the child', async () => {
  expect(await show(null, <FamilyHome />)).toContain('Fees due now');
  await show(null, <FamilyAccount />);
  expect(await show(null, <StudentNotices />)).toContain('PTM');
  await show(null, <StudentCalendar />);
  const home = await show('S1', <StudentHome />);
  expect(home).toContain('Aarav Joshi');
  expect(home).not.toContain('ID card');
  expect(home).not.toContain('My bus');
  expect(await show('S1', <StudentProfile />)).toContain("Aarav's profile");
  await show('S1', <AttendanceScreen />);
  await show('S1', <StudentHomework />);
  await show('S1', <StudentTimetable />);
  expect(await show('S1', <StudentMarks />)).not.toContain('Tests');
  await show('S1', <StudentReportCards />);
  expect(await show('S1', <StudentFees />)).toContain("Aarav's fees");
  expect(await show('S1', <StudentLeaveScreen />)).not.toContain('Send to class teacher');

  for (const [path, options] of mockCalls) {
    expect(path).toMatch(/^\/api\/Family\//);
    expect(options?.method).toBeUndefined();
    expect(options?.body).toBeUndefined();
  }
});
