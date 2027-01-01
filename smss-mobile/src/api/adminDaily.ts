import { api } from './index';

// The School Admin's daily screens, on the same endpoints smss-web uses. The school always comes from the token.

// ---- academic year, sections, subjects (the pickers)
export interface AcademicYear { academicYearId: number; yearName: string; isCurrent: boolean; statusName?: string | null; startDate?: string; endDate?: string; isClosed?: boolean }
export interface Section { sectionId: number; className: string; classSequenceOrder: number; sectionName: string; statusName?: string | null }
export interface Subject { subjectId: number; subjectName: string; statusName?: string | null }
export interface TimetableLookups { teachers: { employeeId: string; fullName: string }[] }
export const getAcademicYears = () => api.request<AcademicYear[]>('/api/AcademicYear');
export const getSections = (academicYearId?: number) => api.request<Section[]>('/api/Sections', { query: { academicYearId } });
export const getSubjects = () => api.request<Subject[]>('/api/Subjects');
export const getTimetableLookups = (sectionId: number, academicYearId: number) => api.request<TimetableLookups>('/api/Timetable/lookups', { query: { sectionId, academicYearId } });

// ---- attendance report (marking itself is in api/teacher.ts: the same endpoints)
export interface ReportOptions {
  academicYearId: number;
  years: { academicYearId: number; startDate: string; endDate: string }[];
  sections: { sectionId: number; className: string; sectionName: string }[];
}
export const getAdminReportOptions = () => api.request<ReportOptions>('/api/Attendance/report/options');

// ---- leave
export interface LeaveType { leaveTypeId: number; typeName: string }
export interface Leave {
  leaveRequestId: number;
  leaveTypeName: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
  decidedByName?: string | null;
  decisionReason?: string | null;
  employeeName?: string;
  studentName?: string;
  className?: string | null;
  sectionName?: string | null;
}
export type LeaveKind = 'staff' | 'student';
const leavePath = (kind: LeaveKind) => (kind === 'staff' ? '/api/EmployeeLeave' : '/api/StudentLeave');
export const getLeaves = (kind: LeaveKind, status: string) => api.request<Leave[]>(leavePath(kind), { query: { status } });
export const getLeaveTypes = (kind: LeaveKind) => api.request<LeaveType[]>('/api/LeaveType', { query: { appliesTo: kind === 'staff' ? 'employee' : 'student' } });
export const decide = (kind: LeaveKind, id: number, body: { decision: 'Approve' | 'Reject'; decisionReason?: string }) =>
  api.request<unknown>(`${leavePath(kind)}/${id}/decide`, { method: 'PUT', body });
export const cancelLeave = (kind: LeaveKind, id: number) => api.request<unknown>(`${leavePath(kind)}/${id}/cancel`, { method: 'POST' });
export interface ApplyLeave { leaveTypeId: number; fromDate: string; toDate: string; reason: string }
export const recordLeave = (kind: LeaveKind, personId: string, body: ApplyLeave) =>
  api.request<unknown>(leavePath(kind), { method: 'POST', body: kind === 'staff' ? { employeeId: personId, ...body } : { studentId: personId, ...body } });
export const getActiveEmployees = () => api.request<{ items: { employeeId: string; fullName: string }[] }>('/api/Employee', { query: { status: 'Active', page: 1, pageSize: 100 } });

// ---- notices
export type NoticeAudience = 'ALL' | 'STAFF' | 'STUDENTS_GUARDIANS';
export interface Notice { noticeId: number; title: string; body: string; audience: NoticeAudience; createdByName: string | null; publishedAt: string; isRead: boolean }
export interface SaveNotice { title: string; body: string; audience: NoticeAudience }
export const getNotices = (audience: string) => api.request<Notice[]>('/api/Notice', { query: { audience } });
export const getMyNotices = () => api.request<Notice[]>('/api/Notice/my');
export const openNotice = (id: number) => api.request<Notice>(`/api/Notice/${id}`);
export const getUnreadCount = () => api.request<{ count: number }>('/api/Notice/unread-count');
export const saveNotice = (id: number | null, body: SaveNotice) => api.request<unknown>(id === null ? '/api/Notice' : `/api/Notice/${id}`, { method: id === null ? 'POST' : 'PUT', body });
export const deleteNotice = (id: number) => api.request<unknown>(`/api/Notice/${id}`, { method: 'DELETE' });

// ---- calendar
export interface EventCategory { eventCategoryId: number; categoryName: string; colorHex: string }
export interface SchoolEvent {
  eventId: number;
  eventTitle: string;
  startDate: string;
  endDate: string;
  isAllDay: boolean;
  startTime?: string | null;
  endTime?: string | null;
  eventCategoryId: number;
  categoryName: string;
  colorHex: string;
  description?: string | null;
}
export interface SaveEvent {
  eventTitle: string;
  startDate: string;
  endDate: string;
  isAllDay: boolean;
  startTime: string | null;
  endTime: string | null;
  eventCategoryId: number;
  description: string | null;
}
export const getEvents = (from: string, to: string) => api.request<SchoolEvent[]>('/api/SchoolEvent', { query: { from, to } });
export const getEventCategories = () => api.request<EventCategory[]>('/api/SchoolEvent/categories');
export const saveEvent = (id: number | null, body: SaveEvent) => api.request<unknown>(id === null ? '/api/SchoolEvent' : `/api/SchoolEvent/${id}`, { method: id === null ? 'POST' : 'PUT', body });
export const deleteEvent = (id: number) => api.request<unknown>(`/api/SchoolEvent/${id}`, { method: 'DELETE' });

// ---- homework
export interface Homework {
  homeworkId: number;
  academicYearId: number;
  className: string;
  sectionId: number;
  sectionName: string;
  subjectName: string;
  teacherName: string;
  title: string;
  description?: string | null;
  assignedDate: string;
  dueDate: string;
  hasAttachment: boolean;
  attachmentFileName?: string | null;
}
export const getHomework = (academicYearId: number, sectionId?: number, subjectId?: number) =>
  api.request<Homework[]>('/api/Homework', { query: { academicYearId, sectionId, subjectId } });
export const createHomework = (body: { academicYearId: number; sectionId: number; subjectId: number; employeeId: string; title: string; description: string | null; assignedDate: string; dueDate: string }) =>
  api.request<Homework>('/api/Homework', { method: 'POST', body });
export const removeHomeworkAttachment = (id: number) => api.request<unknown>(`/api/Homework/${id}/attachment/remove`, { method: 'POST' });

// ---- live dashboard
export interface LiveDriver {
  driverId: string;
  driverName: string;
  vehicleLabel: string;
  vehiclePlate: string;
  areas: string[];
  latitude: number | null;
  longitude: number | null;
  speedKmh: number | null;
  status: 'LIVE' | 'STALE' | 'OFFLINE';
  ageSeconds: number | null;
}
export interface LiveBoard { counts: { live: number; stale: number; offline: number }; items: LiveDriver[] }
export const getLiveBoard = () => api.request<LiveBoard>('/api/Transport/live');
