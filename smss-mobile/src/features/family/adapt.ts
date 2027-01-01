// The parent API's answers in the shapes the student screens read (pure, unit-tested). Nothing is invented: what the parent API does not send is left empty.
import type { FamilyAttendance, FamilyChild, FamilyEvent, FamilyHomework, FamilyLeave, FamilyNotice, FamilyProfile, FamilyReportCard, FamilyTimetable } from '../../api/family';
import type { Homework, MyProfile, MyReportCard, Notice, SchoolEvent, StudentDashboard, StudentLeave, StudentYear, TodayClass } from '../../api/student';
import { apiDayOfWeek } from '../../lib/dates';
import { readOnlyBanner } from './rules';

export const toNotice = (n: FamilyNotice): Notice => ({ noticeId: n.noticeId, title: n.title, body: n.body, audience: '', createdByName: n.postedBy, publishedAt: n.publishedAt, isRead: n.isRead });
export const toEvent = ({ title, ...e }: FamilyEvent): SchoolEvent => ({ ...e, eventTitle: title });
export const toHomework = (h: FamilyHomework): Homework => ({ ...h, hasAttachment: false, attachmentFileName: null });
export const toLeave = (l: FamilyLeave): StudentLeave => ({ ...l, appliedAt: '', decisionReason: null });
export const toReportCard = (c: FamilyReportCard): MyReportCard => ({ ...c, termName: c.scope === 'TERM' ? c.termName : null, rank: null });
export const toProfile = (p: FamilyProfile): MyProfile => ({ ...p, guardians: [] });

/** The year line of a child: the read-only banner and the server's "not in the current year" notice. */
export function toStudentYear(c: FamilyChild): StudentYear {
  const message = [readOnlyBanner(c.chipState), c.yearNotice].filter(Boolean).join(' ');
  return { academicYearName: c.academicYearName, currentYearName: null, isCurrent: !c.yearNotice, message: message || null };
}

/** Today's lessons from the weekly grid. The parent API has no "done / now" state, so none is shown. */
export function todayClasses(grid: FamilyTimetable, today: string): TodayClass[] {
  const day = apiDayOfWeek(today);
  return grid.rows.flatMap((r) => {
    const entry = r.cells.find((c) => c.dayOfWeek === day)?.entry;
    return entry
      ? [{ periodNumber: r.period.periodNumber, subjectName: entry.subjectName, teacherName: entry.employeeName ?? '', roomNo: entry.roomNo, startTime: r.period.startTime, endTime: r.period.endTime, status: '' }]
      : [];
  });
}

/** A part that failed (or is locked for the school) is null / empty; the rest of the home still shows. */
export function toDashboard(c: FamilyChild, today: string, attendance: FamilyAttendance | null, grid: FamilyTimetable | null, leave: FamilyLeave[]): StudentDashboard {
  return {
    profile: { studentId: c.studentId, fullName: c.fullName, admissionNumber: c.admissionNumber, className: c.className, sectionName: c.sectionName, rollNumber: c.rollNumber, academicYearName: c.academicYearName },
    attendance: attendance
      ? {
          presentCount: attendance.summary.byStatus['PRESENT'] ?? 0,
          absentCount: attendance.summary.byStatus['ABSENT'] ?? 0,
          totalMarkedDays: attendance.summary.markedDays,
          presentPercentage: attendance.summary.presentPercentage,
          // empty: the month view may go back without a limit (the parent API does not say when the year began)
          from: '',
          to: attendance.to,
        }
      : null,
    unreadNoticesCount: 0,
    today,
    todayClasses: grid ? todayClasses(grid, today) : [],
    recentLeave: [...leave].sort((a, b) => b.leaveRequestId - a.leaveRequestId).slice(0, 1).map(toLeave),
  };
}
