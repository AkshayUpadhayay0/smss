import { useQuery } from '@tanstack/react-query';
import * as teacher from '../../api/teacher';

// The teacher app's query keys and hooks. The cache is cleared on sign-in / sign-out, so keys need no user id.
export const teacherKeys = {
  dashboard: ['teacher', 'dashboard'] as const,
  timetable: ['teacher', 'timetable'] as const,
  mySections: ['teacher', 'my-sections'] as const,
  sectionAttendance: (id: number) => ['teacher', 'section-attendance', id] as const,
  homework: ['teacher', 'homework'] as const,
  types: ['teacher', 'assessment-types'] as const,
  roster: (year: number, section: number, subject: number) => ['teacher', 'roster', year, section, subject] as const,
  /** The prefix of every leave query, so a decision refreshes them all. */
  leave: ['teacher', 'student-leave'] as const,
  // Everything about ONE class has the section id in its key, so one class can never be shown another's data.
  classLeave: (section: number) => ['teacher', 'student-leave', section] as const,
  classToday: (section: number) => ['teacher', 'class-today', section] as const,
  myClass: ['teacher', 'my-class'] as const,
  me: ['teacher', 'me'] as const,
  myLeave: ['teacher', 'my-leave'] as const,
  leaveTypes: ['teacher', 'leave-types'] as const,
  assessments: ['teacher', 'assessments'] as const,
  student: (section: number, studentId: string) => ['teacher', 'student', section, studentId] as const,
  studentAttendance: (studentId: string, from: string, to: string) => ['teacher', 'student-attendance', studentId, from, to] as const,
  sectionFee: (section: number) => ['teacher', 'section-fee', section] as const,
  report: (section: number, academicYear: number | null, year: number, month: number) => ['teacher', 'class-report', section, academicYear, year, month] as const,
  reportOptions: (academicYear: number | null) => ['teacher', 'class-report-options', academicYear] as const,
};

export const useTeacherDashboard = () => useQuery({ queryKey: teacherKeys.dashboard, queryFn: teacher.getTeacherDashboard });
export const useMyTimetable = (enabled = true) => useQuery({ queryKey: teacherKeys.timetable, queryFn: teacher.getMyTimetable, enabled });
export const useMySections = (enabled = true) => useQuery({ queryKey: teacherKeys.mySections, queryFn: teacher.getMySections, enabled });
export const useMyHomework = () => useQuery({ queryKey: teacherKeys.homework, queryFn: teacher.getMyHomework });
export const useAssessmentTypes = () => useQuery({ queryKey: teacherKeys.types, queryFn: teacher.getAssessmentTypes, staleTime: 5 * 60_000 });
export const useStudentLeave = (enabled = true) => useQuery({ queryKey: teacherKeys.leave, queryFn: () => teacher.getStudentLeave(), enabled });
export const useClassLeave = (sectionId: number) => useQuery({ queryKey: teacherKeys.classLeave(sectionId), queryFn: () => teacher.getStudentLeave(sectionId) });
/** Today's counts for one class's card. A key of its own: the marking form below must not share a cache with it. */
export const useClassToday = (sectionId: number, enabled: boolean) => useQuery({ queryKey: teacherKeys.classToday(sectionId), queryFn: () => teacher.getSectionAttendance(sectionId), enabled });
/** This month's fee status of one of the teacher's own sections. */
export const useSectionFee = (sectionId: number, enabled: boolean) => useQuery({ queryKey: teacherKeys.sectionFee(sectionId), queryFn: () => teacher.getSectionFee(sectionId), enabled });
export const useMyClass = () => useQuery({ queryKey: teacherKeys.myClass, queryFn: teacher.getMyClass });
export const useMonthlyReport = (sectionId: number, academicYearId: number | null, year: number, month: number) =>
  useQuery({ queryKey: teacherKeys.report(sectionId, academicYearId, year, month), queryFn: () => teacher.getMonthlyReport(sectionId, academicYearId, year, month) });
export const useReportOptions = (academicYearId: number | null) => useQuery({ queryKey: teacherKeys.reportOptions(academicYearId), queryFn: () => teacher.getReportOptions(academicYearId) });

/**
 * The roster being marked. A form is seeded from this, so it must not silently refetch under the teacher's unsaved marks: no refetch on focus /
 * reconnect, and a long staleTime. An explicit pull-to-refresh or Retry still reloads it.
 */
export const useSectionAttendance = (sectionId: number) =>
  useQuery({
    queryKey: teacherKeys.sectionAttendance(sectionId),
    queryFn: () => teacher.getSectionAttendance(sectionId),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
    gcTime: 0,
  });

/** The students a test must cover (same no-silent-refetch reasoning as above). */
export const useAssessmentRoster = (year: number | null, section: number | null, subject: number | null) =>
  useQuery({
    queryKey: teacherKeys.roster(year ?? 0, section ?? 0, subject ?? 0),
    queryFn: () => teacher.getAssessmentRoster(year as number, section as number, subject as number),
    enabled: year !== null && section !== null && subject !== null,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
    gcTime: 0,
  });
