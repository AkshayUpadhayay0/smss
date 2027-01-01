import { api } from './index';
import { upload } from './adminPeople';
import type { PickedFile } from './teacher';

// Section change, leaving, transfer certificates, promotion and Excel import, on the same endpoints smss-web uses. The server decides what is allowed.

const post = <T>(path: string, body?: unknown) => api.request<T>(path, { method: 'POST', body });
const get = <T>(path: string, query?: Record<string, string | number | boolean | undefined>) => api.request<T>(path, { query });

export type SearchScope = 'LIVE' | 'LEFT' | 'PROMOTION_OUTCOME';
export interface FoundStudent { studentId: string; name: string; admissionNumber: string; label: string }
export const findStudents = (q: string, scope: SearchScope, yearId?: number) => get<FoundStudent[]>('/api/Student/search', { q, scope, yearId });

export interface DueRow { feeDueId: number; feeType: string; dueDate: string; outstanding: number }

// ---- leaving
export interface LeavingCheck {
  studentId: string; studentName: string; className: string | null; sectionName: string | null; yearName: string; leavingDate: string;
  canRecord: boolean; blockers: string[]; outstanding: number; requiresOverride: boolean;
}
export const checkLeaving = (studentId: string, leavingDate?: string) => get<LeavingCheck>('/api/StudentLeaving/check', { studentId, leavingDate });
export const recordLeaving = (body: { studentId: string; type: 'LEFT' | 'TRANSFERRED_OUT'; leavingDate?: string; reason: string; confirm: true; overrideDues?: boolean; overrideReason?: string }) =>
  post<{ studentName: string }>('/api/StudentLeaving/record', body);
export interface LeavingCorrection { studentId: string; studentName: string; outcome: string | null; leavingDate: string | null; canCorrect: boolean; blockers: string[] }
export const checkLeavingCorrection = (studentId: string) => get<LeavingCorrection>('/api/StudentLeaving/correction/check', { studentId });
export const correctLeaving = (studentId: string, reason: string) => post<unknown>('/api/StudentLeaving/correction', { studentId, reason, confirm: true });
export interface Leaver { studentId: string; studentName: string; admissionNumber: string; className: string | null; sectionName: string | null; outcome: string; leavingDate: string | null; reason: string | null; yearName: string }
export const getLeavers = () => get<Leaver[]>('/api/StudentLeaving/leavers');

// ---- section change
export interface SectionCheck {
  studentId: string; studentName: string; className: string; yearName: string; currentSectionName: string; currentRoll: string | null; canChange: boolean; blockers: string[];
  targets: { sectionId: number; sectionName: string; maxStrength: number | null; enrolled: number; isFull: boolean; nextRoll: string }[];
}
export const checkSection = (studentId: string) => get<SectionCheck>('/api/SectionChanges/check', { studentId });
export const changeSection = (body: { studentId: string; toSectionId: number; effectiveDate?: string; reason: string; rollNumber?: string; confirm: true }) =>
  post<{ studentName: string; fromSection: string; toSection: string; toRoll: string | null }>('/api/SectionChanges', body);
export interface SectionHistory { changeId: number; fromSection: string; toSection: string; effectiveDate: string; reason: string; changedBy: string | null }
export const getSectionHistory = (studentId: string) => get<SectionHistory[]>('/api/SectionChanges/history', { studentId });

// ---- transfer certificates
export interface TcCheck {
  studentId: string; studentName: string; className: string | null; sectionName: string | null; yearName: string; outcome: string | null; leavingDate: string;
  canIssue: boolean; blockers: string[]; outstanding: number; requiresOverride: boolean; suggestedConduct: string;
}
export interface Certificate { certificateId: number; certificateNumber: string; studentId: string; studentName: string; status: 'ISSUED' | 'VOID'; issuedAt: string; voidReason: string | null; duplicates: number }
export interface IssueCertificate {
  studentId: string; conduct?: string; remarks?: string; confirm: true; overrideDues?: boolean; overrideReason?: string;
  nationality?: string; religion?: string; category?: string; qualifiedForPromotion?: boolean; promotedToClass?: string; workingDays?: number; daysPresent?: number;
  feeConcession?: string; applicationDate?: string; boardConduct?: string;
}
export const checkCertificate = (studentId: string) => get<TcCheck>('/api/TransferCertificates/check', { studentId });
export const issueCertificate = (body: IssueCertificate) => post<Certificate>('/api/TransferCertificates/issue', body);
export const getCertificates = (status?: string) => get<Certificate[]>('/api/TransferCertificates', { status });
export const voidCertificate = (id: number, reason: string) => post<unknown>(`/api/TransferCertificates/${id}/void`, { reason, confirm: true });
export const certificatePath = (id: number) => `/api/TransferCertificates/${id}/pdf`;
export const duplicatePath = (id: number) => `/api/TransferCertificates/${id}/duplicate`;

// ---- promotion
export type Decision = 'PROMOTE' | 'REPEAT' | 'PASS_OUT' | 'LEAVE';
export type RowStatus = 'READY' | 'BLOCKED' | 'NEEDS_ATTENTION' | 'NO_DECISION' | 'ALREADY_ENROLLED' | 'ALREADY_RECORDED';
export interface DecisionInput { studentId: string; decision?: Decision | null; toClassId?: number | null; toSectionId?: number | null; rollNumber?: string | null }
export interface PreviewRequest { sourceYearId: number; targetYearId: number; classId: number; sectionId: number | null; promotionDate: string | null; decisions: DecisionInput[] }
export interface PromotionRow {
  studentId: string; admissionNumber: string; studentName: string; sourceSectionName: string; sourceRollNumber: string | null; decision: Decision | null; decisionSource: string;
  target: { classId: number; className: string; sectionId: number | null; sectionName: string | null } | null;
  rollNumber: string | null; status: RowStatus; outstanding: number; dues: DueRow[]; transportArea?: string | null; transportSkipReason?: string | null; transportFee?: number | null; issues: string[]; notes: string[];
}
export interface PromotionPreview {
  sourceYearName: string; targetYearName: string; targetYearStart: string; targetYearStarted: boolean; nextClassName: string | null; isLastClass: boolean;
  classesWithoutFeeStructure: string[]; needsFeeAcknowledgement: boolean;
  counts: { total: number; ready: number; blocked: number; needsAttention: number; noDecision: number; alreadyEnrolled: number; alreadyRecorded: number };
  targetOptions: { classId: number; className: string; sections: { sectionId: number; sectionName: string; maxStrength: number | null; enrolled: number }[] }[];
  rows: PromotionRow[];
}
export interface PromotionResult {
  batchId: number | null; promoted: number; repeated: number; passedOut: number; left: number; overridden: number; feesAssigned: number; feesNoStructure: number; transportCarried?: number;
  items: { studentId: string; studentName: string; outcome: 'DONE' | 'OVERRIDDEN' | 'SKIPPED'; reason: string | null }[];
  feeFailures: { studentId: string; studentName: string; reason: string }[];
  transportSkipped?: { studentId: string; studentName: string; reason: string }[];
}
export const previewPromotion = (body: PreviewRequest) => post<PromotionPreview>('/api/Promotion/preview', body);
export const runPromotion = (body: PreviewRequest & { confirm: true; overrideReason: string | null; overrideStudentIds: string[]; acknowledgeNoFeeStructure: boolean; confirmBackdating: boolean; carryTransport: boolean }) =>
  post<PromotionResult>('/api/Promotion/execute', body);
export interface PendingPromotion {
  hasPair: boolean; sourceYearName: string | null; targetYearName: string | null; total: number; blocked: number;
  rows: { studentId: string; studentName: string; className: string; sectionName: string; outstanding: number; status: 'BLOCKED' | 'NO_DECISION' }[];
}
export const getPendingPromotion = () => get<PendingPromotion>('/api/Promotion/pending');
export interface PromotionCorrection {
  studentId: string; studentName: string; sourceYearName: string; outcome: string | null; canCorrect: boolean; blockers: string[];
  willRemove: { newYearName: string | null; className: string | null; sectionName: string | null; enrolment: boolean; feeItems: number; dues: number; duesAmount: number };
}
export const checkPromotionCorrection = (studentId: string, sourceYearId: number) => get<PromotionCorrection>('/api/Promotion/corrections/check', { studentId, sourceYearId });
export const correctPromotion = (studentId: string, sourceYearId: number, reason: string) => post<unknown>('/api/Promotion/corrections', { studentId, sourceYearId, reason, confirm: true });

// ---- Excel import of existing students
export const importTemplatePath = '/api/StudentImport/template';
export interface ImportPreview {
  summary: { total: number; ok: number; warnings: number; errors: number; importable: number; canImport: boolean };
  fileErrors: string[]; academicYearName: string; yearStart?: string; yearStarted?: boolean;
  classesWithoutFeeStructure?: { className: string; students: number }[];
  rows: { rowNumber: number; status: 'OK' | 'WARNING' | 'ERROR'; messages: string[]; fullName: string; className: string; sectionName: string; guardianHint?: string }[];
}
export interface ImportResult {
  imported: number; academicYearName: string; firstStudentId: string; lastStudentId: string; skippedRows?: number; skippedRowNumbers?: number[]; notes: string[];
  feesAssigned?: number; feesNoStructure?: number; feesFailed?: { studentId: string; studentName: string; reason: string }[];
}
export const previewImport = (file: PickedFile) => upload<ImportPreview>('/api/StudentImport/preview', file);
export const commitImport = (file: PickedFile, backdate: string | null) =>
  upload<ImportResult>('/api/StudentImport/commit', file, backdate ? { chargeFromYearStart: 'true', confirmBackdating: 'true', reason: backdate } : { chargeFromYearStart: 'false' });
