import { useQuery, type QueryKey } from '@tanstack/react-query';
import * as family from '../../api/family';
import * as student from '../../api/student';
import * as adapt from '../family/adapt';
import { familyKeys, useChildren } from '../family/queries';
import { lastThirtyDays } from '../family/rules';
import { useIsOpen } from '../lock/queries';
import { useChildId, useSource } from './source';

// One place for the student screens' query keys and hooks, for a student AND for a guardian looking at a child (see ./source).
// The cache is cleared on sign-in / sign-out (src/auth/session.tsx), so keys need no user id.
export const studentKeys = {
  year: ['student', 'year'] as const,
  dashboard: ['student', 'dashboard'] as const,
  homework: ['student', 'homework'] as const,
  marks: ['student', 'marks'] as const,
  timetable: ['student', 'timetable'] as const,
  notices: ['student', 'notices'] as const,
  unread: ['student', 'unread-count'] as const,
  bus: ['student', 'my-bus'] as const,
  attendance: (from: string, to: string) => ['student', 'attendance', from, to] as const,
  profile: ['student', 'profile'] as const,
  fees: ['student', 'fees'] as const,
  idCard: ['student', 'id-card'] as const,
  leave: ['student', 'leave'] as const,
  leaveTypes: ['student', 'leave-types'] as const,
  events: (from: string, to: string) => ['student', 'events', from, to] as const,
  upcoming: ['student', 'upcoming-events'] as const,
  reportCards: ['student', 'report-cards'] as const,
};

interface Read<T> { queryKey: QueryKey; queryFn: () => Promise<T> }
const read = <T>(queryKey: QueryKey, queryFn: () => Promise<T>): Read<T> => ({ queryKey, queryFn });
/** The same data, mine or a child's: `kid` is used when a guardian has a child open. */
function useEither<T>(mine: Read<T>, kid: (id: string) => Read<T>, enabled = true) {
  const id = useChildId();
  return useQuery<T>({ ...(id ? kid(id) : mine), enabled });
}

/** A parent has no server "today" for a child: the phone's date, as the parent screens always used. */
export const phoneToday = () => lastThirtyDays(new Date()).to;

/** The child a guardian has open (undefined in the student's own app). */
export function useCurrentChild() {
  const id = useChildId();
  return useChildren(!!id).data?.children.find((c) => c.studentId === id);
}

const orNull = <T>(p: Promise<T>) => p.catch(() => null);

async function childDashboard(id: string) {
  const window = lastThirtyDays(new Date());
  const [children, attendance, grid, leave] = await Promise.all([
    family.getChildren(),
    orNull(family.getAttendance(id, window.from, window.to)),
    orNull(family.getTimetable(id)),
    orNull(family.getLeave(id)),
  ]);
  const child = children.children.find((c) => c.studentId === id);
  if (!child) throw new Error('child not found');
  return adapt.toDashboard(child, window.to, attendance, grid, leave ?? []);
}

export function useStudentYear() {
  const child = useCurrentChild();
  const own = useQuery({ queryKey: studentKeys.year, queryFn: student.getStudentYear, enabled: !useSource() });
  return child ? { ...own, data: adapt.toStudentYear(child) } : own;
}
export function useDashboard() {
  const source = useSource();
  // the family-wide pages (no child open) have no dashboard at all
  return useEither(read(studentKeys.dashboard, student.getDashboard), (id) => read(familyKeys.child(id, 'dashboard'), () => childDashboard(id)), !source || !!source.studentId);
}
export const useHomework = (enabled = true) =>
  useEither(read(studentKeys.homework, student.getHomework), (id) => read(familyKeys.child(id, 'homework'), async () => (await family.getHomework(id)).map(adapt.toHomework)), enabled);
export const useTimetable = () =>
  useEither(read<student.TimetableGrid>(studentKeys.timetable, student.getTimetable), (id) =>
    read<student.TimetableGrid>(familyKeys.child(id, 'timetable'), async () => {
      const g = await family.getTimetable(id);
      return { ...g, rows: g.rows.map((r) => ({ period: r.period, cells: r.cells.map((c) => ({ dayOfWeek: c.dayOfWeek, entry: c.entry ? { ...c.entry, employeeName: c.entry.employeeName ?? '' } : null })) })) };
    }),
  );
export const useOwnAttendance = (from: string, to: string, enabled = true) =>
  useEither(read(studentKeys.attendance(from, to), () => student.getOwnAttendance(from, to)), (id) => read(familyKeys.child(id, 'attendance', from, to), () => family.getAttendance(id, from, to)), enabled);
export const useProfile = () => useEither(read(studentKeys.profile, student.getMyProfile), (id) => read(familyKeys.child(id, 'profile'), async () => adapt.toProfile(await family.getProfile(id))));
export const useFees = () =>
  useEither(read<student.MyFees>(studentKeys.fees, student.getMyFees), (id) =>
    read<student.MyFees>(familyKeys.child(id, 'fees'), async () => ({ academicYearName: null, ...(await family.getFees(id)) })),
  );
export const useMyLeave = () => useEither(read(studentKeys.leave, student.getMyLeave), (id) => read(familyKeys.child(id, 'leave'), async () => (await family.getLeave(id)).map(adapt.toLeave)));
export const useReportCards = (enabled = true) =>
  useEither(read(studentKeys.reportCards, student.getMyReportCards), (id) => read(familyKeys.child(id, 'reports'), async () => (await family.getReportCards(id)).map(adapt.toReportCard)), enabled);
/** Exam dates of the child's class: the parent API only (a student has no such call). */
export function useExamSchedule() {
  const id = useChildId();
  return useQuery({ queryKey: familyKeys.child(id ?? '', 'exams'), queryFn: () => family.getExamSchedule(id!), enabled: !!id });
}
export function useReceipt(paymentId: number) {
  const id = useChildId();
  return useQuery({ queryKey: familyKeys.child(id ?? '', 'receipt', String(paymentId)), queryFn: () => family.getReceipt(id!, paymentId), enabled: !!id });
}

// ---- only a student's own (a guardian has no such data): never asked for a child
export const useMarks = (enabled = true) => {
  const guardian = !!useSource();
  return useQuery({ queryKey: studentKeys.marks, queryFn: student.getMarks, enabled: enabled && !guardian });
};
export const useIdCard = () => useQuery({ queryKey: studentKeys.idCard, queryFn: student.getIdCardPreview });
export const useLeaveTypes = () => useQuery({ queryKey: studentKeys.leaveTypes, queryFn: student.getLeaveTypes });
/**
 * The student's bus. Polled every `pollSeconds` ONLY while the screen is focused (and, through react-query's focus manager, only while the app is in the foreground);
 * the answer is never reused for long: a position older than a few seconds is stale news.
 */
export const useMyBus = (pollSeconds: number | false, enabled = true) => {
  const guardian = !!useSource();
  return useQuery({ queryKey: studentKeys.bus, queryFn: student.getMyBus, enabled: enabled && !guardian, refetchInterval: pollSeconds === false ? false : pollSeconds * 1000, staleTime: 0, gcTime: 60_000 });
};

// ---- notices and calendar: a guardian's are the family-wide ones, whichever child is open
export function useNotices(enabled = true) {
  const guardian = !!useSource();
  return useQuery({ queryKey: guardian ? familyKeys.notices : studentKeys.notices, queryFn: guardian ? async () => (await family.getNotices()).map(adapt.toNotice) : student.getNotices, enabled });
}
/** Asks nothing while Notices is locked. */
export function useUnreadCount() {
  const guardian = !!useSource();
  const open = useIsOpen();
  return useQuery({ queryKey: guardian ? familyKeys.unread : studentKeys.unread, queryFn: guardian ? family.getUnreadNotices : student.getUnreadCount, enabled: open('NOTICES') });
}
export function useEvents(from: string, to: string, enabled = true) {
  const guardian = !!useSource();
  return useQuery({
    queryKey: guardian ? familyKeys.calendar(from, to) : studentKeys.events(from, to),
    queryFn: guardian ? async () => (await family.getCalendar(from, to)).map(adapt.toEvent) : () => student.getEvents(from, to),
    enabled,
  });
}
/** The parent API has no "upcoming" call: the next 90 days of the calendar, the first five. */
async function familyUpcoming() {
  const now = new Date();
  const today = phoneToday();
  const later = lastThirtyDays(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 90)).to;
  return (await family.getCalendar(today, later)).map(adapt.toEvent).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 5);
}
export function useUpcomingEvents(enabled = true) {
  const guardian = !!useSource();
  return useQuery({ queryKey: guardian ? ['family', 'upcoming'] : studentKeys.upcoming, queryFn: guardian ? familyUpcoming : () => student.getUpcomingEvents(5), enabled });
}

/** The server's "today" (from the dashboard). Undefined until the dashboard has loaded. */
export function useServerToday() {
  const dashboard = useDashboard();
  return { today: dashboard.data?.today, query: dashboard };
}
