import { api } from './index';

// Fee setup, on the same endpoints smss-web uses. Fee types are a simple list (api/adminSetup.ts).
const get = <T>(path: string, query?: Record<string, string | number | boolean | undefined>) => api.request<T>(path, { query });
const post = <T>(path: string, body?: unknown) => api.request<T>(path, { method: 'POST', body });
const put = <T>(path: string, body: unknown) => api.request<T>(path, { method: 'PUT', body });
const del = <T>(path: string) => api.request<T>(path, { method: 'DELETE' });

// ---- concessions
export type ConcessionType = 'PERCENTAGE' | 'FIXED';
export interface Concession { concessionId: number; concessionName: string; concessionCode: string; concessionType: ConcessionType; value: number; applicableFeeTypeId?: number | null; applicableFeeTypeName?: string | null; isActive: boolean }
export interface ConcessionRequest { concessionName: string; concessionCode: string; concessionType: ConcessionType; value: number; applicableFeeTypeId: number | null }
export const getAllConcessions = () => get<Concession[]>('/api/FeeConcession');
export const saveConcession = (id: number | null, body: ConcessionRequest) => (id === null ? post<Concession>('/api/FeeConcession', body) : put<Concession>(`/api/FeeConcession/${id}`, body));
export const toggleConcession = (id: number) => post<Concession>(`/api/FeeConcession/${id}/toggle-status`);

// ---- tax types
export interface Tax { taxTypeId: number; taxName: string; taxCode: string; ratePercent: number; description?: string | null; isActive: boolean }
export interface TaxRequest { taxName: string; taxCode: string; ratePercent: number; description: string | null }
export const getAllTaxTypes = () => get<Tax[]>('/api/TaxType', { includeInactive: true });
export const saveTax = (id: number | null, body: TaxRequest) => (id === null ? post<Tax>('/api/TaxType', body) : put<Tax>(`/api/TaxType/${id}`, body));
export const setTaxActive = (id: number, active: boolean) => post<Tax>(`/api/TaxType/${id}/${active ? 'activate' : 'deactivate'}`);

// ---- late fee
export type LateRuleType = 'FLAT' | 'PER_DAY' | 'PERCENT';
export interface LateRuleValues { enabled: boolean; ruleType: LateRuleType | null; amount: number | null; percent: number | null; graceDays: number; capPerDue: number | null; taxApplies: boolean }
export interface LateVersion extends LateRuleValues { versionId: number; effectiveFrom: string; fromBeginning: boolean; feeTypes: string[]; createdAt: string | null; createdBy: string | null; state: 'CURRENT' | 'FUTURE' | 'EARLIER' | 'REPLACED'; canDelete: boolean }
export interface LateRule extends LateRuleValues { updatedAt: string | null; updatedBy: string | null; feeTypes: { feeTypeId: number; name: string; isActive: boolean; appliesLateFee: boolean }[]; today: string; earliestEffectiveFrom: string | null; versions: LateVersion[] }
export type LateRuleRequest = LateRuleValues & { feeTypeIds: number[]; effectiveFrom: string };
export interface LateImpact { effectiveFrom: string; newlyChargeableCount: number; newlyChargeableStudents: number; newlyChargeableTotal: number; changedCount: number; changedDifference: number; noLongerCount: number; noLongerTotal: number }
export const getLateRule = () => get<LateRule>('/api/LateFee/rule');
export const previewLateRule = (body: LateRuleRequest) => post<LateImpact>('/api/LateFee/rule/preview', body);
export const saveLateRule = (body: LateRuleRequest) => put<LateRule>('/api/LateFee/rule', body);
export const deleteLateVersion = (id: number) => del<LateRule>(`/api/LateFee/rule/versions/${id}`);

// ---- fee structures
export interface StructureSummary { feeStructureId: number; academicYearId: number; classId: number; className: string; structureName: string; isActive: boolean; lineCount: number }
export interface StructureLine { feeTypeId: number; feeTypeName: string; frequencyId: number; amount: number; dueDay?: number | null; effectiveFrom: string; hasDues?: boolean }
export interface Structure extends StructureSummary { hasAssignedStudents?: boolean; details: StructureLine[] }
export interface LineRequest { feeTypeId: number; frequencyId: number; amount: number; dueDay: number | null; effectiveFrom: string }
/** The body of the 409 that asks before dues are removed. */
export interface Removal { confirmationRequired?: boolean; kind?: 'LINE_REMOVAL'; duesCount: number; totalAmount: number; itemsDeactivated?: number; lines?: { feeTypeName: string; pastCount: number; pastAmount: number; futureCount: number; futureAmount: number }[] }
export interface Frequency { frequencyId: number; frequencyName: string; frequencyCode: string }
export interface FeeTypeOption { feeTypeId: number; feeTypeName: string; isActive: boolean }
export const getStructures = (academicYearId: number) => get<StructureSummary[]>('/api/FeeStructure', { academicYearId });
export const getStructure = (id: number) => get<Structure>(`/api/FeeStructure/${id}`);
export const createStructure = (body: { academicYearId: number; classId: number; structureName: string; details: LineRequest[] }) => post<Structure>('/api/FeeStructure', body);
export const updateStructure = (id: number, body: { structureName: string; details: LineRequest[]; confirmDueRemoval?: boolean; confirmLineRemoval?: boolean }) => put<Structure>(`/api/FeeStructure/${id}`, body);
export const toggleStructure = (id: number) => post<Structure>(`/api/FeeStructure/${id}/toggle-status`);
export const getFrequencies = () => get<Frequency[]>('/api/FeeStructure/frequencies');
export const getFeeTypes = () => get<FeeTypeOption[]>('/api/FeeType');
export interface Backdating { fromDate: string; toDate: string; studentsCount: number; duesCount: number; totalAmount: number; students: { studentId: string; studentName: string; duesCount: number; amount: number }[] }
const backdating = (id: number, feeTypeId: number) => `/api/FeeStructure/${id}/lines/${feeTypeId}/backdating`;
export const previewBackdating = (id: number, feeTypeId: number, fromDate: string) => post<Backdating>(`${backdating(id, feeTypeId)}/preview`, { fromDate });
export const applyBackdating = (id: number, feeTypeId: number, body: { fromDate: string; reason: string; expectedDuesCount: number }) => post<{ duesCount: number; totalAmount: number; studentsCount: number }>(`${backdating(id, feeTypeId)}/apply`, { ...body, confirm: true });
