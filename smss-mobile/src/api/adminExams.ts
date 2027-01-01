import { api } from './index';
import { upload } from './adminPeople';
import type { PickedFile } from './teacher';

// Examinations and report cards, on the same endpoints smss-web uses. The school comes from the token.

type Query = Record<string, string | number | boolean | undefined>;
const get = <T>(path: string, query?: Query) => api.request<T>(path, { query });
const post = <T>(path: string, body?: unknown) => api.request<T>(path, { method: 'POST', body });
const put = <T>(path: string, body: unknown) => api.request<T>(path, { method: 'PUT', body });
const remove = <T>(path: string) => api.request<T>(path, { method: 'DELETE' });

export type Mode = 'MARKS' | 'GRADES';
export type ScaleKind = 'PERCENT_BANDS' | 'RATING';
export type EntryMode = 'MARKS' | 'GRADE';
export type AreaCategory = 'CO_SCHOLASTIC' | 'DISCIPLINE' | 'OTHER';

// ---- grade scales
export interface Band { gradeCode: string; label: string; minPercent?: number | null; isFail: boolean; gradePoint?: number | null; description?: string | null }
export interface ScaleItem { gradeScaleId: number; scaleName: string; kind: ScaleKind; bandCount: number; schemeCount: number; areaCount: number }
export interface Scale extends ScaleItem { bands: Band[] }
export interface ScalePreset { code: string; name: string; note: string; bands: Band[] }
export interface SaveScale { name: string; kind: ScaleKind; bands: Band[] }
export const getScales = () => get<ScaleItem[] | null>('/api/GradeScale').then((l) => l ?? []);
export const getScale = (id: number) => get<Scale>(`/api/GradeScale/${id}`);
export const getScalePresets = () => get<ScalePreset[] | null>('/api/GradeScale/presets').then((l) => l ?? []);
export const saveScale = (id: number | null, body: SaveScale) => (id === null ? post<Scale>('/api/GradeScale', body) : put<Scale>(`/api/GradeScale/${id}`, body));
export const scaleFromPreset = (presetCode: string) => post<Scale>('/api/GradeScale/from-preset', { presetCode, name: null });
export const deleteScale = (id: number) => remove<unknown>(`/api/GradeScale/${id}`);

// ---- activity areas
export interface Area { areaId: number; category: AreaCategory; name: string; sequence: number; ratingScaleId: number; ratingScaleName: string }
export type SaveArea = Pick<Area, 'category' | 'name' | 'sequence' | 'ratingScaleId'>;
export const getAreas = () => get<Area[] | null>('/api/ReportActivityArea').then((l) => l ?? []);
export const saveArea = (id: number | null, body: SaveArea) => (id === null ? post<Area>('/api/ReportActivityArea', body) : put<Area>(`/api/ReportActivityArea/${id}`, body));
export const deleteArea = (id: number) => remove<unknown>(`/api/ReportActivityArea/${id}`);
export const addStarterAreas = () => post<{ created: number }>('/api/ReportActivityArea/starter');

// ---- schemes
export interface Template { key: string; name: string; modes: Mode[]; orientation: string; implemented: boolean }
export interface SchemePreset {
  code: string; name: string; description: string; evaluationMode: Mode; templateKey: string; scaleName: string; showRank: boolean; skills: string[];
  terms: { name: string; exams: { name: string; maxMarks: number }[] }[];
}
export interface SchemeItem { schemeId: number; schemeName: string; academicYearId: number; academicYearName: string; evaluationMode: Mode; classNames: string[]; termCount: number; examCount: number; subjectCount: number }
export interface SchemeExam { examId: number; name: string; defaultMaxMarks: number; weightPoints: number }
export interface SchemeTerm { termId: number; name: string; startDate: string; endDate: string; yearWeight?: number | null; exams: SchemeExam[] }
export interface SchemeSubject { schemeSubjectId: number; classId: number; className: string; subjectId: number; subjectName: string; displayOrder: number; labelOverride?: string | null; includeInTotal: boolean; skills: { skillId: number; name: string }[] }
export interface SchemeCell { examId: number; schemeSubjectId: number; maxMarks?: number | null; weightPoints?: number | null; entryMode: EntryMode }
export interface SaveScheme {
  name: string; academicYearId: number; evaluationMode: Mode; gradeScaleId: number | null; yearCombine: string; subjectPassPercent: number; overallPassPercent: number;
  showRank: boolean; rankScope: string; attendanceSource: string; percentageRounding: string; templateKey: string;
}
export interface Scheme extends Omit<SaveScheme, 'name'> {
  schemeId: number; schemeName: string; academicYearName: string; classes: { classId: number; className: string }[]; terms: SchemeTerm[]; subjects: SchemeSubject[]; cells: SchemeCell[]; warnings: string[];
}
export interface SaveTerm { termId: number | null; name: string; startDate: string; endDate: string; yearWeight: number | null; exams: { examId: number | null; name: string; defaultMaxMarks: number; weightPoints: number | null }[] }
export interface SaveSchemeSubject { classId: number; subjectId: number; displayOrder: number; labelOverride: string | null; includeInTotal: boolean }
export interface FromPreset {
  presetCode: string; academicYearId: number; schemeName: string; classIds: number[]; termDates: { startDate: string; endDate: string }[]; templateKey: string; showRank: boolean;
  percentageRounding?: string; subjectPassPercent?: number; overallPassPercent?: number;
}
export const getSchemes = () => get<SchemeItem[] | null>('/api/ReportScheme').then((l) => l ?? []);
export const getScheme = (id: number) => get<Scheme>(`/api/ReportScheme/${id}`);
export const getSchemePresets = () => get<SchemePreset[] | null>('/api/ReportScheme/presets').then((l) => l ?? []);
export const getTemplates = () => get<Template[] | null>('/api/ReportScheme/templates').then((l) => l ?? []);
export const saveScheme = (id: number | null, body: SaveScheme) => (id === null ? post<Scheme>('/api/ReportScheme', body) : put<Scheme>(`/api/ReportScheme/${id}`, body));
export const deleteScheme = (id: number) => remove<unknown>(`/api/ReportScheme/${id}`);
export const cloneScheme = (id: number) => post<Scheme>(`/api/ReportScheme/${id}/clone`, { name: null, academicYearId: null });
export const schemeFromPreset = (body: FromPreset) => post<Scheme>('/api/ReportScheme/from-preset', body);
export const saveSchemeClasses = (id: number, classIds: number[]) => put<Scheme>(`/api/ReportScheme/${id}/classes`, { classIds });
export const saveSchemeTerms = (id: number, terms: SaveTerm[]) => put<Scheme>(`/api/ReportScheme/${id}/terms`, { terms });
export const saveSchemeSubjects = (id: number, subjects: SaveSchemeSubject[]) => put<Scheme>(`/api/ReportScheme/${id}/subjects`, { subjects });
export const saveSchemeMatrix = (id: number, cells: SchemeCell[]) => put<Scheme>(`/api/ReportScheme/${id}/matrix`, { cells });
export const saveSchemeSkills = (id: number, subjects: { schemeSubjectId: number; skills: string[] }[]) => put<Scheme>(`/api/ReportScheme/${id}/skills`, { subjects });
export const getClassSubjects = (classId: number, academicYearId: number) => get<{ subjectId: number; subjectName: string }[] | null>('/api/ClassSubject', { classId, academicYearId }).then((l) => l ?? []);

// ---- exam schedule
export interface ScheduleScheme {
  schemeId: number; schemeName: string; academicYearName: string; classNames: string[]; classes: { classId: number; className: string }[];
  exams: { examId: number; termName: string; examName: string; examDate?: string | null; classDates: { classId: number; examDate: string }[] }[];
}
export const getSchedule = () => get<ScheduleScheme[] | null>('/api/ReportSchedule').then((l) => l ?? []);
export const saveSchedule = (body: { schemeId: number; exams: { examId: number; examDate: string | null; classDates: { classId: number; examDate: string }[] }[] }) => put<ScheduleScheme>('/api/ReportSchedule', body);

// ---- marks entry
export type EntryState = 'ENTERED' | 'ABSENT' | 'EXEMPT';
export type CellStatus = 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED' | 'ACCEPTED';
export interface MarksRow {
  schemeId: number; schemeName: string; termId: number; termName: string; examId: number; examName: string; examSubjectId: number; subjectName: string;
  className: string; sectionId: number; sectionName: string; status: CellStatus; locked: boolean; canEnter: boolean; canReview: boolean;
}
export interface GradeOption { code: string; label: string }
export interface GridCell { skillId?: number | null; state?: EntryState | null; marks?: number | null; gradeCode?: string | null }
export interface GridStudent { studentId: string; rollNumber: string; fullName: string; onRoster: boolean; remark?: string | null; improvement?: string | null; cells: GridCell[] }
export interface Grid {
  examSubjectId: number; sectionId: number; examName: string; subjectName: string; className: string; sectionName: string; entryMode: EntryMode; maxMarks?: number | null;
  skills: { skillId: number; name: string }[]; gradeOptions: GradeOption[]; status: Exclude<CellStatus, 'NOT_STARTED'>; version: number; locked: boolean;
  canEdit: boolean; canEditRemarks?: boolean; showImprovement?: boolean; canAccept: boolean; canReopen: boolean; readOnlyReason?: string | null; students: GridStudent[];
}
export interface Entry { studentId: string; skillId?: number; state: EntryState | 'NONE'; marks?: number; gradeCode?: string }
export interface Remark { studentId: string; remark: string; improvement?: string }
export interface UploadPreview { rows: number; cells: number; issues: { row: number; message: string }[]; entries: Entry[] }
export const getMarksContext = () => get<{ rows: MarksRow[] }>('/api/ReportMarks/context');
export const getGrid = (examSubjectId: number, sectionId: number) => get<Grid>('/api/ReportMarks/grid', { examSubjectId, sectionId });
export const saveGrid = (examSubjectId: number, sectionId: number, version: number, entries: Entry[], remarks: Remark[]) =>
  put<Grid>('/api/ReportMarks/grid', { examSubjectId, sectionId, version, entries, ...(remarks.length ? { remarks } : {}) });
export const saveRemarks = (examSubjectId: number, sectionId: number, remarks: Remark[]) => put<Grid>('/api/ReportMarks/remarks', { examSubjectId, sectionId, remarks });
export const submitGrid = (examSubjectId: number, sectionId: number, version: number) => post<Grid>('/api/ReportMarks/submit', { examSubjectId, sectionId, version });
export const acceptGrid = (examSubjectId: number, sectionId: number, version: number) => post<Grid>('/api/ReportMarks/accept', { examSubjectId, sectionId, version });
export const reopenGrid = (examSubjectId: number, sectionId: number, version: number, reason: string) => post<Grid>('/api/ReportMarks/reopen', { examSubjectId, sectionId, version, reason });
export const templatePath = (examSubjectId: number, sectionId: number) => `/api/ReportMarks/template?examSubjectId=${examSubjectId}&sectionId=${sectionId}`;
/** A dry run: nothing is saved. */
export const previewUpload = (examSubjectId: number, sectionId: number, file: PickedFile) =>
  upload<UploadPreview>(`/api/ReportMarks/upload?examSubjectId=${examSubjectId}&sectionId=${sectionId}&apply=false`, file);

// ---- class report
export interface Completeness {
  schemeId: number; sectionId: number; className: string; sectionName: string; rosterCount: number; canLock: boolean;
  terms: {
    termId: number; termName: string; locked: boolean; lastUnlockReason?: string | null; cells: number; accepted: number; submitted: number; draft: number; notStarted: number; readyToLock: boolean;
    exams: { examId: number; name: string }[];
    subjects: { schemeSubjectId: number; subjectName: string; cells: { examId: number; examSubjectId: number; status: CellStatus; missing: number }[] }[];
  }[];
}
export interface ActivityGrades {
  termId: number; sectionId: number; canEdit: boolean; readOnlyReason?: string | null; areas: { areaId: number; name: string; options: GradeOption[] }[];
  students: { studentId: string; rollNumber: string; fullName: string; grades: Record<string, string> }[];
}
export interface TermStudent { studentId: string; rollNumber: string; fullName: string; remark?: string | null; conduct?: string | null; rankText?: string | null; manualWorkingDays?: number | null; manualPresentDays?: number | null }
export interface TermStudents { termId: number; sectionId: number; attendanceSource: string; evaluationMode: string; canEdit: boolean; readOnlyReason?: string | null; students: TermStudent[] }
export interface TermAttendance { from: string; to: string; warning?: string | null; students: { studentId: string; workingDays?: number | null; presentDays?: number | null; percentage?: number | null }[] }
export interface YearStudent { studentId: string; rollNumber: string; fullName: string; promotionDecision?: string | null; promotedTo?: string | null; newSessionDate?: string | null }
export interface YearStudents { schemeId: number; sectionId: number; canEdit: boolean; readOnlyReason?: string | null; students: YearStudent[] }
export const getCompleteness = (schemeId: number, sectionId: number) => get<Completeness>('/api/ReportClass/completeness', { schemeId, sectionId });
export const lockTerm = (termId: number, sectionId: number, confirmExcluded: boolean) => post<{ excluded?: { name: string }[] }>('/api/ReportClass/lock', { termId, sectionId, confirmExcluded });
export const unlockTerm = (termId: number, sectionId: number, reason: string) => post<unknown>('/api/ReportClass/unlock', { termId, sectionId, reason });
export const getActivity = (termId: number, sectionId: number) => get<ActivityGrades>('/api/ReportClass/activity-grades', { termId, sectionId });
export const saveActivity = (termId: number, sectionId: number, grades: { studentId: string; areaId: number; gradeCode: string }[]) => put<ActivityGrades>('/api/ReportClass/activity-grades', { termId, sectionId, grades });
export const getTermStudents = (termId: number, sectionId: number) => get<TermStudents>('/api/ReportClass/term-students', { termId, sectionId });
export const saveTermStudents = (termId: number, sectionId: number, students: TermStudent[]) =>
  put<TermStudents>('/api/ReportClass/term-students', {
    termId,
    sectionId,
    students: students.map((s) => ({ studentId: s.studentId, remark: s.remark ?? null, conduct: s.conduct ?? null, rankText: s.rankText ?? null, manualWorkingDays: s.manualWorkingDays ?? null, manualPresentDays: s.manualPresentDays ?? null })),
  });
export const getTermAttendance = (termId: number, sectionId: number) => get<TermAttendance>('/api/ReportClass/attendance', { termId, sectionId });
export const getYearStudents = (schemeId: number, sectionId: number) => get<YearStudents>('/api/ReportClass/year-students', { schemeId, sectionId });
export const saveYearStudents = (schemeId: number, sectionId: number, students: YearStudent[]) =>
  put<YearStudents>('/api/ReportClass/year-students', {
    schemeId,
    sectionId,
    students: students.map((s) => ({ studentId: s.studentId, promotionDecision: s.promotionDecision ?? null, promotedTo: s.promotedTo ?? null, newSessionDate: s.newSessionDate || null })),
  });

// ---- results and publishing
export type Scope = 'TERM' | 'YEAR';
export type ResultStatus = 'PASS' | 'FAIL' | 'INCOMPLETE';
export interface Publication { publicationId: number; termName?: string | null; className: string; sectionName: string; version: number; status: 'PUBLISHED' | 'SUPERSEDED'; publishedAt: string; note?: string | null; studentCount: number; excludedCount: number }
export interface ResultPreview {
  schemeId: number; sectionId: number; className: string; sectionName: string; scope: Scope; termId?: number | null; termName?: string | null; mode: string; templateAvailable: boolean; templateMessage?: string | null;
  showRank: boolean; unlockedTerms: string[]; canPublish: boolean; canDownloadDraft: boolean; unmarkedDates: string[]; current?: Publication | null;
  students: { studentId: string; name: string; rollNumber: string; result: ResultStatus; obtained?: number | null; outOf?: number | null; percent?: number | null; grade?: string | null; rank?: number | null; failedSubjects: string[] }[];
}
export interface PublishBody { schemeId: number; sectionId: number; scope: Scope; termId: number | null; note: string | null; confirmExcluded: boolean; acknowledgeAttendance: boolean }
export interface PublicationDetail { cards: { studentId: string; name: string; admissionNumber: string; rollNumber: string; result: ResultStatus }[]; excluded: { name: string }[] }
export interface BulkPart { fromRoll: string; toRoll: string; count: number }
export const getResultPreview = (schemeId: number, sectionId: number, scope: Scope, termId: number | null) =>
  get<ResultPreview>('/api/ReportResult/preview', { schemeId, sectionId, scope, termId: termId ?? undefined });
export const publishResults = (body: PublishBody) => post<{ publication?: Publication | null }>('/api/ReportResult/publish', body);
export const getPublications = (schemeId: number, sectionId: number) => get<Publication[] | null>('/api/ReportResult/publications', { schemeId, sectionId }).then((l) => l ?? []);
export const getPublication = (id: number) => get<PublicationDetail>(`/api/ReportResult/publications/${id}`);
export const cardPdfPath = (publicationId: number, studentId: string) => `/api/ReportResult/publications/${publicationId}/cards/${encodeURIComponent(studentId)}/pdf`;
export const bulkPdfPath = (publicationId: number) => `/api/ReportCard/${publicationId}/bulk`;
export const draftPdfPath = (schemeId: number, sectionId: number, scope: Scope, termId: number | null, studentId: string) =>
  `/api/ReportResult/draft-pdf?schemeId=${schemeId}&sectionId=${sectionId}&scope=${scope}${termId ? `&termId=${termId}` : ''}&studentId=${encodeURIComponent(studentId)}`;

// ---- report card settings
export interface Design { code: string; name: string; description: string; modes: Mode[]; orientation: string; available: boolean; supportsPhoto?: boolean }
export interface CardSettingsBody {
  primaryColor: string; secondaryColor: string; headerLine: string | null; recognitionText: string | null; udiseCode: string | null; footerText: string | null; rulesText: string | null;
  showCover: boolean; showRules: boolean; showAttendance: boolean; showGradeLegend: boolean; showPhoto: boolean;
}
export interface CardSettings extends Omit<CardSettingsBody, 'showPhoto'> {
  showPhoto?: boolean; hasSignature: boolean; hasLogo: boolean; designs: Design[]; schemes: { schemeId: number; schemeName: string; evaluationMode: Mode; templateKey: string; classNames: string[] }[];
}
const SETTINGS = '/api/ReportCardSettings';
export const getCardSettings = () => get<CardSettings>(SETTINGS);
export const saveCardSettings = (body: CardSettingsBody) => put<CardSettings>(SETTINGS, body);
export const uploadSignature = (file: PickedFile) => upload<unknown>(`${SETTINGS}/signature`, file);
export const removeSignature = () => post<unknown>(`${SETTINGS}/signature/remove`, {});
export const setSchemeDesign = (schemeId: number, templateKey: string) => put<unknown>(`${SETTINGS}/scheme-design`, { schemeId, templateKey });
export const previewDesign = (templateKey: string, settings: CardSettingsBody, terms: number) => post<{ pages: string[] }>(`${SETTINGS}/preview`, { templateKey, settings, terms });
