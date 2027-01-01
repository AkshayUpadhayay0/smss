import { api } from './index';

// Typed endpoint module for the STUDENT app. Shapes follow smss-api's DTOs (camelCase JSON; dates "yyyy-MM-dd", times "HH:mm:ss").
// The school and the student always come from the token: nothing here sends a school id or a student id.

export interface DashboardProfile {
  studentId: string;
  fullName: string;
  admissionNumber: string;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
  academicYearName: string | null;
}

export interface DashboardAttendance {
  presentCount: number;
  absentCount: number;
  totalMarkedDays: number;
  presentPercentage: number | null;
  from: string;
  to: string;
}

export interface TodayClass {
  periodNumber: number;
  subjectName: string;
  teacherName: string;
  roomNo: string | null;
  startTime: string;
  endTime: string;
  /** Completed / InProgress / Upcoming: computed by the server. */
  status: string;
}

export interface Notice {
  noticeId: number;
  title: string;
  body: string;
  audience: string;
  createdByName: string | null;
  publishedAt: string;
  isRead: boolean;
}

/** Pending / Approved / Rejected / Cancelled: derived by the server, never recomputed here. */
export interface StudentLeave {
  leaveRequestId: number;
  leaveTypeName: string;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: string;
  appliedAt: string;
  decisionReason: string | null;
}

export interface StudentDashboard {
  profile: DashboardProfile;
  /** null when that part could not be loaded on the server. */
  attendance: DashboardAttendance | null;
  unreadNoticesCount: number;
  /** The SERVER's date. Every "today" decision in the app uses this, never the phone's clock. */
  today: string;
  todayClasses: TodayClass[];
  recentLeave: StudentLeave[];
}

export interface StudentYear {
  academicYearName: string | null;
  currentYearName: string | null;
  /** True when the student is enrolled in the school's current year. */
  isCurrent: boolean;
  /** The banner; null when isCurrent. */
  message: string | null;
}

export const getStudentYear = () => api.request<StudentYear>('/api/Student/me/year');
export const getDashboard = () => api.request<StudentDashboard>('/api/StudentDashboard');

export interface Homework {
  homeworkId: number;
  subjectName: string;
  teacherName: string;
  title: string;
  description: string | null;
  assignedDate: string;
  dueDate: string;
  hasAttachment: boolean;
  attachmentFileName: string | null;
}

export const getHomework = () => api.request<Homework[]>('/api/Homework/student/my');

export interface MarkResult {
  assessmentId: number;
  title: string;
  assessmentTypeName: string;
  subjectName: string;
  testDate: string;
  maxMarks: number;
  /** null when the student was absent. */
  obtainedMarks: number | null;
  isAbsent: boolean;
}

export const getMarks = () => api.request<MarkResult[]>('/api/Assessment/student/my');

export interface TimetableEntry {
  subjectName: string;
  employeeName: string;
  roomNo: string | null;
}
export interface TimetableRow {
  period: { periodId: number; periodNumber: number; startTime: string; endTime: string };
  cells: { dayOfWeek: number; entry: TimetableEntry | null }[];
}
export interface TimetableGrid {
  days: { dayOfWeek: number; name: string }[];
  rows: TimetableRow[];
  entryCount: number;
}

export const getTimetable = () => api.request<TimetableGrid>('/api/Timetable/student/my');

export const getNotices = () => api.request<Notice[]>('/api/Notice/my');
export const getUnreadCount = async () => (await api.request<{ count: number }>('/api/Notice/unread-count')).count;
/** Opening a notice marks it read: the API does that on this GET. There is deliberately NO separate mark-read call. */
export const getNotice = (id: number) => api.request<Notice>(`/api/Notice/${id}`);

export interface AttendanceDay {
  date: string;
  statusCode: string;
  statusName: string;
}
export interface OwnAttendance {
  from: string;
  to: string;
  days: AttendanceDay[];
  summary: { markedDays: number; byStatus: Record<string, number>; presentPercentage: number | null };
}

// GET /api/Attendance/student/my: at most 92 days per request; a calendar month is always within that.
export const getOwnAttendance = (from: string, to: string) => api.request<OwnAttendance>('/api/Attendance/student/my', { query: { from, to } });

// ---- "Where is my bus": GET /api/Transport/my-bus (Student role only). The server answers with ONLY these fields: no phone, photo, address or licence, and no
// coordinates for an OFFLINE bus. assigned:false is a normal 200.
export type BusStatus = 'LIVE' | 'STALE' | 'OFFLINE';

export interface MyBusItem {
  driverName: string;
  vehicleLabel: string;
  vehiclePlate: string;
  status: BusStatus;
  latitude: number | null;
  longitude: number | null;
  /** Seconds since the last location arrived (LIVE and STALE only). */
  ageSeconds: number | null;
  /** This driver's approximate times for the STUDENT'S OWN area, "HH:mm" or null. */
  morningPickupTime: string | null;
  afternoonDropTime: string | null;
}

/** A driver of the student's area who is not on duty now but has approximate times there. No status, no position. */
export interface MyBusScheduled {
  driverName: string;
  vehicleLabel: string;
  vehiclePlate: string;
  morningPickupTime: string | null;
  afternoonDropTime: string | null;
}

export interface MyBus {
  assigned: boolean;
  area: { areaName: string } | null;
  /** On duty now. A driver is in `buses` or in `scheduled`, never both. */
  buses: MyBusItem[];
  /** Not on duty now, with at least one time on this area. */
  scheduled: MyBusScheduled[];
  serverTime: string;
  message: string | null;
}

export const getMyBus = () => api.request<MyBus>('/api/Transport/my-bus');

// ---- profile, fees, ID card (all "me": nothing here selects a student)
export interface MyGuardian { fullName: string; relationship: string; mobileNumber: string | null; email: string | null }
export interface MyProfile {
  studentId: string;
  fullName: string;
  admissionNumber: string;
  statusName: string;
  academicYearName: string | null;
  className: string | null;
  sectionName: string | null;
  rollNumber: string | null;
  genderName: string | null;
  dateOfBirth: string;
  bloodGroupName: string | null;
  address: string | null;
  guardians: MyGuardian[];
}
export const getMyProfile = () => api.request<MyProfile>('/api/Student/me');

export interface MyFeeDue { feeTypeName: string; dueDate: string; amountDue: number; amountPaid: number; balance: number; status: string; academicYearName?: string | null }
export interface MyFees {
  academicYearName: string | null;
  hasFees: boolean;
  overallStatus: string;
  totalDue: number;
  totalPaid: number;
  balance: number;
  dues: MyFeeDue[];
  payments: { paymentId?: number; paymentDate: string; amount: number; receiptNumber: string; paymentMode: string; lateFee?: { decision: string; amount: number; ruleText?: string | null } | null }[];
  earlierYears?: { academicYearId: number; academicYearName: string; outstanding: number }[];
}
export const getMyFees = () => api.request<MyFees>('/api/Student/me/fees');

/** Both faces of the student's own card, PNG as base64. The PDF is downloaded from ID_CARD_PDF. */
export const getIdCardPreview = () => api.request<{ frontPng: string; backPng: string }>('/api/Student/me/id-card/preview');
export const ID_CARD_PDF = '/api/Student/me/id-card';

// ---- own leave
export interface LeaveType { leaveTypeId: number; typeName: string }
export const getLeaveTypes = () => api.request<LeaveType[]>('/api/LeaveType', { query: { appliesTo: 'student' } });
export const getMyLeave = () => api.request<StudentLeave[]>('/api/StudentLeave/my');
export interface ApplyMyLeave { leaveTypeId: number; fromDate: string; toDate: string; reason: string }
export const applyMyLeave = (body: ApplyMyLeave) => api.request<StudentLeave>('/api/StudentLeave/my', { method: 'POST', body });
export const cancelMyLeave = (id: number) => api.request<StudentLeave>(`/api/StudentLeave/my/${id}/cancel`, { method: 'POST' });

// ---- school calendar
export interface SchoolEvent { eventId: number; eventTitle: string; startDate: string; endDate: string; isAllDay: boolean; startTime: string | null; endTime: string | null; categoryName: string; colorHex: string; description: string | null }
export const getEvents = (from: string, to: string) => api.request<SchoolEvent[]>('/api/SchoolEvent', { query: { from, to } });
export const getUpcomingEvents = (take: number) => api.request<SchoolEvent[]>('/api/SchoolEvent/upcoming', { query: { take } });

// ---- published report cards
export interface MyReportCard { publicationId: number; schemeName: string; termName: string | null; publishedAt: string; result: string; percent: number | null; grade: string | null; rank: number | null }
export const getMyReportCards = () => api.request<MyReportCard[]>('/api/Student/me/report-cards');
export const reportCardPdf = (publicationId: number) => `/api/Student/me/report-cards/${publicationId}/pdf`;
