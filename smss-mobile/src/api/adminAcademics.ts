import { api } from './index';

// Periods, timetables (versions) and internal tests, on the same endpoints smss-web uses. The school comes from the token.

const post = <T>(path: string, body?: unknown) => api.request<T>(path, { method: 'POST', body });
const put = <T>(path: string, body: unknown) => api.request<T>(path, { method: 'PUT', body });
const remove = <T>(path: string) => api.request<T>(path, { method: 'DELETE' });
type Query = Record<string, string | number | undefined>;
const get = <T>(path: string, query?: Query) => api.request<T>(path, { query });

// ---- bell schedule
export interface Period { periodId: number; slotType: 'PERIOD' | 'BREAK'; periodNumber: number | null; label: string | null; startTime: string; endTime: string; statusName: string; activeEntryCount: number }
export interface PeriodRequest { slotType: 'PERIOD' | 'BREAK'; periodNumber?: number; label?: string; startTime: string; endTime: string }
export const getPeriods = () => get<Period[]>('/api/Period');
export const savePeriod = (id: number | null, body: PeriodRequest) => (id === null ? post<unknown>('/api/Period', body) : put<unknown>(`/api/Period/${id}`, body));
export const togglePeriod = (id: number) => post<unknown>(`/api/Period/${id}/toggle-status`, {});

// ---- timetable versions
export type TimetableState = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export interface TimetableVersion {
  timetableId: number; timetableName: string; scheduleName: string; state: TimetableState; isActive: boolean; everActive: boolean; slotCount: number; needsTeacherCount: number; canDelete: boolean;
}
export interface TimetableEntry { dayOfWeek: number; periodId: number; subjectId: number; subjectName: string; employeeId: string; employeeName: string; roomNo?: string | null }
export interface TimetableGrid {
  timetableState?: TimetableState | null;
  days: { dayOfWeek: number; name: string }[];
  rows: {
    period: { periodId: number; periodNumber: number; startTime: string; endTime: string; slotType?: 'PERIOD' | 'BREAK'; label?: string | null };
    cells: { dayOfWeek: number; entry: TimetableEntry | null; applies?: boolean }[];
  }[];
  entryCount: number;
}
export interface SectionLookups { subjects: { subjectId: number; subjectName: string }[]; teachers: { employeeId: string; fullName: string }[] }
export interface Validation { canActivate: boolean; slotsWithoutTeacher: number; errors: { message: string }[]; warnings: { message: string }[] }
export interface ApplyResult { sections: { sectionId: number; sectionName: string; created: boolean; skipReason?: string | null; slotsCopied: number; slotsNeedingTeacher: number; slotsSkipped: number }[] }
const versions = '/api/Timetables';
export const getVersions = (sectionId: number, academicYearId: number) => get<TimetableVersion[]>(versions, { sectionId, academicYearId });
export const getVersionGrid = (id: number) => get<TimetableGrid>(`${versions}/${id}/grid`);
export const getSectionLookups = (sectionId: number, academicYearId: number) => get<SectionLookups>('/api/Timetable/lookups', { sectionId, academicYearId });
export const createVersion = (sectionId: number, academicYearId: number, timetableName: string, cloneFromTimetableId: number | null) =>
  post<TimetableVersion>(versions, { sectionId, academicYearId, timetableName, cloneFromTimetableId });
export const renameVersion = (id: number, timetableName: string) => post<unknown>(`${versions}/${id}/rename`, { timetableName });
export const assignSlot = (id: number, body: { dayOfWeek: number; periodId: number; subjectId: number; employeeId: string | null; roomNo: string | null }) => post<unknown>(`${versions}/${id}/slots/assign`, body);
export const clearSlot = (id: number, dayOfWeek: number, periodId: number) => post<unknown>(`${versions}/${id}/slots/unassign`, { dayOfWeek, periodId });
export const checkVersion = (id: number) => post<Validation>(`${versions}/${id}/validate`);
export const activateVersion = (id: number) => post<{ slotsWithoutTeacher: number }>(`${versions}/${id}/activate`);
export const archiveVersion = (id: number) => post<unknown>(`${versions}/${id}/archive`);
export const restoreVersion = (id: number) => post<unknown>(`${versions}/${id}/restore`);
export const deleteVersion = (id: number) => remove<unknown>(`${versions}/${id}`);
export const previewApply = (id: number, sectionIds: number[], timetableName: string | null) => post<ApplyResult>(`${versions}/${id}/apply-preview`, { sectionIds, timetableName });
export const applyVersion = (id: number, sectionIds: number[], timetableName: string | null) => post<ApplyResult>(`${versions}/${id}/apply`, { sectionIds, timetableName });

// ---- internal tests (types, roster and create are in api/teacher.ts: the same endpoints)
export interface Assessment {
  assessmentId: number; academicYearId: number; className: string; sectionId: number; sectionName: string; subjectId: number; subjectName: string; assessmentTypeName: string;
  teacherName: string; title: string; testDate: string; maxMarks: number; studentCount: number; absentCount: number;
}
export interface Mark { studentId: string; fullName: string; obtainedMarks?: number | null; isAbsent: boolean }
export const getAssessments = (query: { academicYearId: number; sectionId?: number; subjectId?: number }) => get<Assessment[]>('/api/Assessment', query);
export const getAssessment = (id: number) => get<Assessment & { marks: Mark[] }>(`/api/Assessment/${id}`);
export const updateAssessment = (id: number, body: { title: string; testDate: string; maxMarks: number; marks: { studentId: string; obtainedMarks: number | null; isAbsent: boolean }[] }) =>
  put<unknown>(`/api/Assessment/${id}`, body);
export const deleteAssessment = (id: number) => remove<unknown>(`/api/Assessment/${id}`);
