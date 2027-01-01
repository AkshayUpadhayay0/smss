import { api } from './index';
import type { PickedFile } from './teacher';

// School setup, on the same endpoints smss-web uses. The school comes from the token (document types also carry it in the address, always the session's own).
const get = <T>(path: string, query?: Record<string, string | number | undefined>) => api.request<T>(path, { query });
const post = <T>(path: string, body?: unknown) => api.request<T>(path, { method: 'POST', body });
const put = <T>(path: string, body: unknown) => api.request<T>(path, { method: 'PUT', body });
const del = <T>(path: string) => api.request<T>(path, { method: 'DELETE' });
export const upload = <T>(path: string, file: PickedFile) => {
  const form = new FormData();
  form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  return api.request<T>(path, { method: 'POST', formData: form });
};

// ---- academic years
export type YearState = 'CLOSED' | 'CURRENT' | 'UPCOMING' | 'PAST' | 'IN_SESSION';
export interface YearUsage { enrolments: number; feeStructures: number; attendanceRows: number; timetableEntries: number; classTeachers: number; homework: number; tests: number; events: number }
export interface Year { academicYearId: number; yearName: string; startDate: string; endDate: string; isCurrent: boolean; isClosed: boolean; statusName?: string | null; state: YearState; usage?: YearUsage }
export interface YearRequest { yearName: string; startDate: string; endDate: string }
export const getYears = () => get<Year[]>('/api/AcademicYear');
export const saveYear = (id: number | null, body: YearRequest) => (id === null ? post<Year>('/api/AcademicYear', body) : put<Year>(`/api/AcademicYear/${id}`, body));
export const yearAction = (id: number, action: 'toggle-status' | 'reopen' | 'set-current') => post<Year>(`/api/AcademicYear/${id}/${action}`);
export const closeYear = (id: number) => post<Year>(`/api/AcademicYear/${id}/close`, { note: null });

// ---- copy a year's setup, and assign the missing fees
export type CopyPart = 'CLASSES_SECTIONS' | 'SUBJECTS' | 'SCHEDULES' | 'CLASS_TEACHERS' | 'TIMETABLE' | 'FEE_STRUCTURES' | 'REPORT_SCHEMES' | 'HOLIDAYS_EVENTS';
export interface CopyResultPart { part: CopyPart; label: string; created: number; details: { kind: string; count: number }[]; notes: { kind: string; count: number }[]; samples?: string[]; skippedExisting: number; skippedWithReason: number; skipped: { reason: string; count: number; examples: string[] }[] }
export interface CopyResult { sourceYearName: string; targetYearName: string; parts: CopyResultPart[] }
const copyPath = (target: number, source: number) => `/api/AcademicSetup/years/${target}/copy-from/${source}`;
export const previewCopy = (target: number, source: number, parts: CopyPart[], feeIncreasePercent: number) => post<CopyResult>(`${copyPath(target, source)}/preview`, { parts, feeIncreasePercent });
export const applyCopy = (target: number, source: number, parts: CopyPart[], feeIncreasePercent: number) => post<CopyResult>(`${copyPath(target, source)}/apply`, { parts, confirm: true, feeIncreasePercent });
export interface FeeRepairPreview { yearName: string; missingCount: number; wouldAssign: number; maxPerRun: number; yearStart: string; yearStarted: boolean; backdatingAllowed: boolean; classesWithoutStructure: { className: string; students: number }[] }
export interface FeeRepairResult { assigned: number; skippedNoStructure: number; remaining: number; backdated: boolean; failed: { studentId: string; studentName: string; className: string; reason: string }[] }
export const getMissingFees = (yearId: number) => get<FeeRepairPreview>(`/api/FeeRepair/years/${yearId}/missing`);
export const assignMissingFees = (yearId: number, body: { chargeFromYearStart: boolean; confirmBackdating: boolean; reason: string | null }) => post<FeeRepairResult>(`/api/FeeRepair/years/${yearId}/assign`, body);

// ---- classes and sections
export interface SchoolClass { classId: number; className: string; classCode?: string | null; sequenceOrder: number; nextClassId?: number | null; nextClassName?: string | null; statusName?: string | null }
export interface ClassRequest { className: string; classCode: string | null; sequenceOrder: number; nextClassId: number | null; academicYearId?: number }
export interface SchoolSection { sectionId: number; classId: number; className: string; classSequenceOrder: number; sectionName: string; maxStrength?: number | null; statusName?: string | null }
export interface SectionRequest { classId: number; sectionName: string; maxStrength: number | null; academicYearId?: number }
export const getClasses = (academicYearId?: number) => get<SchoolClass[]>('/api/Classes', { academicYearId });
export const saveClass = (id: number | null, body: ClassRequest) => (id === null ? post<SchoolClass>('/api/Classes', body) : put<SchoolClass>(`/api/Classes/${id}`, body));
export const toggleClass = (id: number) => post<SchoolClass>(`/api/Classes/${id}/toggle-status`);
export const getSections = (academicYearId?: number) => get<SchoolSection[]>('/api/Sections', { academicYearId });
export const saveSection = (id: number | null, body: SectionRequest) => (id === null ? post<SchoolSection>('/api/Sections', body) : put<SchoolSection>(`/api/Sections/${id}`, body));
export const toggleSection = (id: number) => post<SchoolSection>(`/api/Sections/${id}/toggle-status`);

// ---- what a year offers, and its subjects
export interface OfferingSection { sectionId: number; sectionName: string; isActive: boolean; offered: boolean; masterMaxStrength?: number | null; maxStrength?: number | null; enrolments: number; hasClassTeacher: boolean; timetableEntries: number }
export interface OfferingClass { classId: number; className: string; isActive: boolean; offered: boolean; hasFeeStructure: boolean; sections: OfferingSection[] }
export interface YearOffering { academicYearId: number; yearName: string; isClosed: boolean; offeredClasses: number; offeredSections: number; classes: OfferingClass[] }
export interface OfferingRequest { classes: { classId: number; sections: { sectionId: number; maxStrength: number | null }[] }[] }
export const getOffering = (yearId: number) => get<YearOffering>(`/api/AcademicSetup/years/${yearId}/classes`);
export const saveOffering = (yearId: number, body: OfferingRequest) => put<YearOffering>(`/api/AcademicSetup/years/${yearId}/classes`, body);
export interface YearSubject { subjectId: number; subjectName: string; isActive: boolean; mapped: boolean; inUse: number; inUseText?: string | null }
export interface SubjectSection { sectionId: number; sectionName: string; extraSubjectIds: number[]; notTaughtSubjectIds: number[]; inUseSubjectIds: number[] }
export interface YearClassSubjects { academicYearId: number; yearName: string; isClosed: boolean; classId: number; className: string; classOffered: boolean; subjects: YearSubject[]; sections: SubjectSection[] }
export interface YearSubjectsRequest { subjectIds: number[]; sections: { sectionId: number; extraSubjectIds: number[]; notTaughtSubjectIds: number[] }[] }
export const getYearSubjects = (yearId: number, classId: number) => get<YearClassSubjects>(`/api/AcademicSetup/years/${yearId}/classes/${classId}/subjects`);
export const saveYearSubjects = (yearId: number, classId: number, body: YearSubjectsRequest) => put<YearClassSubjects>(`/api/AcademicSetup/years/${yearId}/classes/${classId}/subjects`, body);

// ---- class teachers
export interface TeacherSection { classId: number; className: string; sectionId: number; sectionName: string; employeeId?: string | null; employeeName?: string | null; hasClassTeacher: boolean; effectiveFrom?: string | null }
export interface TeacherList { sections: TeacherSection[]; unassignedCount: number }
export interface EligibleTeacher { employeeId: string; fullName: string; designationName: string }
export interface TeacherHistory { assignmentId: number; employeeName: string; effectiveFrom: string; effectiveTo?: string | null; assignReason?: string | null; assignedByName?: string | null; endReason?: string | null; endedByName?: string | null }
export const getClassTeachers = (academicYearId: number) => get<TeacherList>('/api/ClassTeacher', { academicYearId });
export const getEligibleTeachers = () => get<EligibleTeacher[]>('/api/ClassTeacher/eligible-teachers');
export const getTeacherHistory = (academicYearId: number, sectionId: number) => get<TeacherHistory[]>('/api/ClassTeacher/history', { academicYearId, sectionId });
export const assignClassTeacher = (body: { academicYearId: number; sectionId: number; employeeId: string; reason: string | null; confirmMultipleSections: boolean }) => post<unknown>('/api/ClassTeacher/assign', body);
export const removeClassTeacher = (academicYearId: number, sectionId: number, reason: string | null) => post<unknown>('/api/ClassTeacher/unassign', { academicYearId, sectionId, reason });

// ---- bell schedules and which class follows which on which day
export interface Slot { periodId: number; slotType: 'PERIOD' | 'BREAK'; periodNumber?: number | null; label?: string | null; startTime: string; endTime: string; isActive: boolean; activeEntryCount: number }
export interface Schedule { scheduleId: number; scheduleName: string; isDefault: boolean; slots: Slot[]; assignments: number; deleteBlockedReason?: string | null }
export interface SlotRequest { slotType: 'PERIOD' | 'BREAK'; periodNumber: number | null; label: string | null; startTime: string; endTime: string }
const SCHEDULES = '/api/PeriodSchedules';
export const getSchedules = () => get<Schedule[]>(SCHEDULES);
export const createSchedule = (scheduleName: string, copyFromScheduleId: number | null) => post<Schedule>(SCHEDULES, { scheduleName, copyFromScheduleId });
export const renameSchedule = (id: number, scheduleName: string) => put<Schedule>(`${SCHEDULES}/${id}`, { scheduleName });
export const setDefaultSchedule = (id: number) => post<Schedule>(`${SCHEDULES}/${id}/set-default`);
export const deleteSchedule = (id: number) => del<unknown>(`${SCHEDULES}/${id}`);
export const saveSlot = (id: number, periodId: number | null, body: SlotRequest) => (periodId === null ? post<Schedule>(`${SCHEDULES}/${id}/slots`, body) : put<Schedule>(`${SCHEDULES}/${id}/slots/${periodId}`, body));
export const toggleSlot = (id: number, periodId: number) => post<Schedule>(`${SCHEDULES}/${id}/slots/${periodId}/toggle-status`);
export const deleteSlot = (id: number, periodId: number) => del<Schedule>(`${SCHEDULES}/${id}/slots/${periodId}`);
export interface AssignmentRow { classId: number | null; dayOfWeek: number | null; scheduleId: number }
export interface YearSchedules { isClosed: boolean; schedules: { scheduleId: number; scheduleName: string; isDefault: boolean }[]; classes: { classId: number; className: string }[]; rows: AssignmentRow[] }
export const getYearSchedules = (yearId: number) => get<YearSchedules>(`/api/AcademicSetup/years/${yearId}/schedules`);
export const saveYearSchedules = (yearId: number, rows: AssignmentRow[]) => put<YearSchedules>(`/api/AcademicSetup/years/${yearId}/schedules`, { rows });

// ---- the simple named lists (subjects, departments, designations, fee types)
export type LookupItem = Record<string, unknown> & { description?: string | null; statusName?: string | null; isProtected?: boolean; isOptional?: boolean };
export const getLookup = (path: string) => get<LookupItem[]>(`/api/${path}`);
export const saveLookup = (path: string, id: number | null, body: Record<string, unknown>) => (id === null ? post<LookupItem>(`/api/${path}`, body) : put<LookupItem>(`/api/${path}/${id}`, body));
export const toggleLookup = (path: string, id: number) => post<LookupItem>(`/api/${path}/${id}/toggle-status`);

// ---- document types (the school id is the session's own)
export type AppliesTo = 'STUDENT' | 'EMPLOYEE' | 'BOTH';
export interface DocumentType { documentTypeId: number; documentName: string; documentCode: string; appliesTo: AppliesTo; isRequired: boolean; requiredFrom?: string | null; isActive: boolean }
export interface DocumentTypeRequest { documentName: string; documentCode: string; appliesTo: AppliesTo; isRequired: boolean }
const docs = (schoolId: string) => `/api/DocumentType/${encodeURIComponent(schoolId)}`;
export const getDocumentTypes = (schoolId: string) => get<DocumentType[]>(docs(schoolId));
export const saveDocumentType = (schoolId: string, id: number | null, body: DocumentTypeRequest) =>
  id === null ? post<DocumentType>(docs(schoolId), body) : post<DocumentType>(`${docs(schoolId)}/update`, { documentTypeId: id, ...body });
export const toggleDocumentType = (schoolId: string, id: number) => post<DocumentType>(`${docs(schoolId)}/${id}/toggle-status`);

// ---- ID card
export interface IdCardTemplate { code: string; name: string; description: string; defaultPrimaryColor: string; defaultSecondaryColor: string }
export interface IdCardRequest { templateCode: string; primaryColor: string | null; secondaryColor: string | null; tagline: string | null; website: string | null; email: string | null; termsText: string | null; showDob: boolean; showAddress: boolean; showBloodGroup: boolean; showMotherName: boolean }
export type IdCardSettings = Omit<IdCardRequest, 'primaryColor' | 'secondaryColor'> & { primaryColor: string; secondaryColor: string; hasSignature: boolean; isDefault: boolean; templates: IdCardTemplate[] };
export const getIdCard = () => get<IdCardSettings>('/api/IdCardSettings');
export const saveIdCard = (body: IdCardRequest) => put<IdCardSettings>('/api/IdCardSettings', body);
export const previewIdCard = (body: IdCardRequest) => post<{ frontPng: string; backPng: string }>('/api/IdCardSettings/preview', body);
export const uploadCardSignature = (file: PickedFile) => upload<unknown>('/api/IdCardSettings/signature', file);
export const removeCardSignature = () => post<unknown>('/api/IdCardSettings/signature/remove', {});

// ---- notification settings
export interface NotificationSettings {
  feeReminderEnabled: boolean; feeReminderSendTime: string; feeReminderGraceDays: number; lastFeeReminderRunDate: string | null;
  absentAlertEnabled: boolean; absentAlertSendTime: string; lastAbsentAlertRunDate: string | null;
  feeDueAlertEnabled: boolean; feeDueAlertDay: number; feeDueAlertSendTime: string; lastFeeDueAlertRunMonth: string | null;
  feeReminderTime2: string | null; feeReminderTime3: string | null; feeDueSoonDays: number; feeOverdueMaxDays: number | null; absentPushEnabled: boolean; noticePushEnabled: boolean;
}
export interface NotificationRequest {
  feeReminderEnabled: boolean; feeReminderSendTime: string; feeReminderGraceDays: number; absentAlertEnabled: boolean; absentAlertSendTime: string;
  feeDueAlertEnabled: boolean; feeDueAlertDay: number; feeDueAlertSendTime: string;
  feeReminderTime2?: string; feeReminderTime3?: string; feeDueSoonDays?: number; feeOverdueMaxDays?: number; absentPushEnabled?: boolean; noticePushEnabled?: boolean;
}
export const getNotificationSettings = () => get<NotificationSettings>('/api/NotificationSettings');
export const saveNotificationSettings = (body: NotificationRequest) => put<NotificationSettings>('/api/NotificationSettings', body);
export const previewReminders = () => get<{ date: string; graceDays: number; parentsToRemind: number; studentsToRemind: number; withDevice: number; withoutDevice: number }>('/api/NotificationSettings/fee-reminders/preview');

// ---- import ready-made masters
export type ImportGroup = 'classes' | 'subjects' | 'designations' | 'departments' | 'documentTypes';
export interface ImportItem { key: string; name: string; appliesTo?: AppliesTo | null; isRequired?: boolean | null; alreadyAdded: boolean }
export type ImportCatalog = Record<ImportGroup, ImportItem[]>;
export type ImportResult = Record<ImportGroup | 'sections', { created: number; skipped: number }> & { totalCreated: number };
export const getImportCatalog = () => get<ImportCatalog>('/api/MasterImport/catalog');
export const importMasters = (body: Record<ImportGroup, string[]> & { academicYearId: number | null }) => post<ImportResult>('/api/MasterImport/import', body);
