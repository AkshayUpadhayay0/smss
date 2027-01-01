import { api } from './index';
import { upload } from './adminPeople';
import type { PickedFile } from './teacher';

// Fees and school finance, on the same endpoints smss-web uses. The server computes every figure and checks every rule.

const enc = encodeURIComponent;
const post = <T>(path: string, body?: unknown) => api.request<T>(path, { method: 'POST', body });
const put = <T>(path: string, body: unknown) => api.request<T>(path, { method: 'PUT', body });
type Query = Record<string, string | number | boolean | undefined | null>;
const get = <T>(path: string, query?: Query) => api.request<T>(path, { query });

// ---- student fees
export interface StudentSearchResult { studentId: string; name: string; admissionNumber: string; label: string }
export const searchStudents = (q: string) => get<StudentSearchResult[]>('/api/Student/search', { q, scope: 'LIVE' });
export interface FeeDue { feeDueId: number; feeTypeId?: number; feeTypeName: string; frequencyName: string; dueDate: string; amountDue: number; amountPaid: number; outstanding: number; status: string; academicYearName?: string | null }
export interface FeeDues { academicYearName?: string | null; totalDue: number; totalPaid: number; outstanding: number; overdueAmount: number; dues: FeeDue[]; earlierDues?: FeeDue[]; outstandingEarlierYears?: number }
export const getDues = (studentId: string) => get<FeeDues>(`/api/StudentFee/${enc(studentId)}/fee-dues`);
export interface FeeItem { studentFeeItemId: number; feeTypeName: string; source?: string; installmentPlan: string; installmentPlanName: string; allowedPlans: { code: string; name: string }[]; isOptional: boolean; netAmount: number; isApplicable: boolean }
export const getFeeItems = (studentId: string) => get<{ items: FeeItem[] }>(`/api/StudentFee/${enc(studentId)}/fee-items`);
export const updateFeeItem = (studentId: string, itemId: number, body: { installmentPlan?: string; isApplicable?: boolean }) => put<unknown>(`/api/StudentFee/${enc(studentId)}/fee-items/${itemId}`, body);
export interface StudentFees {
  academicYearId?: number | null;
  structureName?: string | null;
  concessions: { concessionId: number; academicYearId?: number; concessionName: string; concessionType: 'PERCENTAGE' | 'FIXED'; value: number }[];
  availableStructures: { feeStructureId: number; structureName: string }[];
}
export const getStudentFees = (studentId: string) => get<StudentFees>(`/api/StudentFee/${enc(studentId)}`);
export const assignStructure = (studentId: string, feeStructureId: number) => put<unknown>(`/api/StudentFee/${enc(studentId)}/structure`, { feeStructureId });
export const removeConcession = (studentId: string, concessionId: number, academicYearId?: number) =>
  api.request<unknown>(`/api/StudentFee/${enc(studentId)}/concessions/${concessionId}`, { method: 'DELETE', query: { academicYearId } });

// ---- payments
export interface TaxType { taxTypeId: number; taxName: string; ratePercent: number; isActive: boolean }
export interface ConcessionChoice { concessionId: number; concessionName: string; concessionType: 'PERCENTAGE' | 'FIXED'; value: number; applicableFeeTypeId?: number | null; applicableFeeTypeName?: string | null }
export interface LateFeePreview { total: number; taxAmount: number; lines: { feeDueId: number; feeType: string; daysLate: number; amount: number }[] }
export const getTaxTypes = () => get<TaxType[]>('/api/TaxType');
export const getConcessionChoices = () => get<ConcessionChoice[]>('/api/FeePayment/concessions');
export const getLateFeeRule = () => get<{ charging: boolean }>('/api/LateFee/rule');
export const previewLateFee = (studentId: string, body: { allocations: { feeDueId: number; amount: number }[]; taxTypeId?: number }) => post<LateFeePreview>(`/api/LateFee/preview/${enc(studentId)}`, body);
export interface RecordPayment {
  amount: number;
  concessionId?: number;
  concessionReason?: string;
  taxTypeId?: number;
  paymentMode: string;
  allocations: { feeDueId: number; amount: number }[];
  remarks: string | null;
  applyLateFee?: boolean;
  lateFeeNote?: string;
}
export interface PaymentSummary {
  paymentId: number;
  receiptNumber: string;
  paymentDate: string;
  amount: number;
  totalAmount?: number;
  paymentMode: string;
  status: 'Active' | 'Voided';
  voidReason?: string | null;
}
export interface FeeReceipt extends PaymentSummary {
  feeAmount?: number;
  grossAmount?: number;
  concessionName?: string | null;
  concessionAmount?: number;
  taxName?: string | null;
  taxAmount?: number;
  lateFee?: { decision: 'APPLIED' | 'WAIVED'; amount: number } | null;
  remarks?: string | null;
  collectedByName?: string | null;
  school: { name: string; address?: string | null; phone?: string | null; gstin?: string | null };
  student: { studentId: string; name: string; className?: string | null; academicYearName?: string | null };
  lines: { feeDueId: number; feeTypeName: string; dueDate: string; allocatedAmount: number }[];
}
export const recordPayment = (studentId: string, body: RecordPayment) => post<FeeReceipt>(`/api/FeePayment/students/${enc(studentId)}`, body);
export const getPayments = (studentId: string) => get<PaymentSummary[]>(`/api/FeePayment/students/${enc(studentId)}`);
export const voidPayment = (paymentId: number, voidReason: string) => post<unknown>(`/api/FeePayment/${paymentId}/void`, { voidReason });
export const getReceipt = (paymentId: number) => get<FeeReceipt>(`/api/FeePayment/${paymentId}/receipt`);

export interface Refund { refundId: number; voucherNumber: string; paymentId: number; receiptNumber: string; amount: number; date: string; reason: string; status: 'Active' | 'Voided' }
export const getRefunds = (studentId: string) => get<{ items: Refund[] }>('/api/SchoolFinance/refunds', { studentId, pageSize: 100 });
export const refundPayment = (paymentId: number, body: { amount: number; date: string; paymentMode: string; reference: string | null; reason: string; requestId: string }) =>
  post<unknown>(`/api/SchoolFinance/fee-payments/${paymentId}/refunds`, body);
export const voidRefund = (refundId: number, reason: string) => post<unknown>(`/api/SchoolFinance/refunds/${refundId}/void`, { reason });

// ---- fee reports
export interface FeeDashboard {
  academicYearName: string;
  asOf: string;
  totalDue: number;
  totalCollected: number;
  totalOutstanding: number;
  overdueAmount: number;
  overdueCount: number;
  upcomingAmount: number;
  upcomingCount: number;
  concessionGiven?: number;
  taxCollected?: number;
  collectionByMonth: { month: string; label: string; amount: number; totalReceived?: number | null }[];
}
export const getFeeDashboard = (academicYearId: number, classId: number | undefined, days: number) => get<FeeDashboard>('/api/FeeDashboard', { academicYearId, classId, days });
export interface ClassFeeReport {
  className: string;
  students: { studentId: string; fullName: string; sectionName: string; rollNumber?: string | null; totalDue: number; totalCollected: number; outstanding: number; status: string }[];
  totalDue: number;
  totalCollected: number;
  totalOutstanding: number;
}
export const getClassReport = (classId: number, academicYearId: number, sectionId: number | undefined) => get<ClassFeeReport>(`/api/FeeReports/class/${classId}`, { academicYearId, sectionId });
export interface ConcessionsGiven { items: { paymentId: number; receiptNumber: string; paymentDate: string; studentName: string; concessionName: string; concessionAmount: number; status: string }[]; totalItems: number; totalAmount: number }
export const getConcessionsGiven = (from: string | null, to: string | null, page: number) => get<ConcessionsGiven>('/api/FeeReports/concessions-given', { from, to, page, pageSize: 25 });
export interface LateFeeReport {
  totalItems: number;
  chargedAmount: number;
  waivedAmount: number;
  charged: { paymentId: number; receiptNumber: string; paymentDate: string; studentName: string; feeType: string; daysLate: number; amount: number }[];
  waived: { paymentId: number; receiptNumber: string; paymentDate: string; studentName: string; wouldHaveBeen: number; note: string | null }[];
}
export const getLateFeeReport = (from: string | null, to: string | null, view: 'charged' | 'waived', page: number) => get<LateFeeReport>('/api/LateFee/report', { from, to, view, page, pageSize: 25 });

// ---- salaries and payroll
const FIN = '/api/SchoolFinance';
export interface SalaryRevision { salaryId: number; monthlyAmount: number; effectiveFrom: string; note?: string | null; status: 'Active' | 'Voided' }
export interface EmployeeSalary { current?: SalaryRevision | null; upcoming?: SalaryRevision | null; history: SalaryRevision[] }
export const getSalary = (employeeId: string) => get<EmployeeSalary>(`${FIN}/salaries/${enc(employeeId)}`);
export const addSalary = (employeeId: string, body: { monthlyAmount: number; effectiveFrom: string | null; note: string | null }) => post<unknown>(`${FIN}/salaries/${enc(employeeId)}`, body);
export const voidSalaryRevision = (salaryId: number, reason: string) => post<unknown>(`${FIN}/salaries/revisions/${salaryId}/void`, { reason });
export interface SalaryPayment { salaryPaymentId: number; voucherNumber: string; amount: number; paymentDate: string; paymentMode: string; canVoid: boolean }
export interface PayrollRow { employeeId: string; employeeName: string; designationName: string; status: 'Paid' | 'Unpaid' | 'NotSet' | 'Blocked'; salaryAmount?: number | null; canPay: boolean; blockedReason?: string | null; notices: string[]; payment?: SalaryPayment | null }
export interface PayrollMonth { rows: PayrollRow[]; paidCount: number; paidAmount: number; unpaidCount: number; unpaidAmount: number; salaryNotSetCount: number }
export const getPayroll = (month: number, year: number) => get<PayrollMonth>(`${FIN}/payroll`, { month, year });
export interface PayHeader { month: number; year: number; paymentDate: string; paymentMode: string; reference: string | null }
export interface PayItem { employeeId: string; amount: number; differenceNote: string | null }
export const paySalary = (header: PayHeader, item: PayItem) => post<unknown>(`${FIN}/payroll/payments`, { ...header, ...item });
export const paySalaries = (header: PayHeader, items: PayItem[]) =>
  post<{ paidCount: number; failedCount: number; results: { employeeId: string; paid: boolean; message: string }[] }>(`${FIN}/payroll/payments/bulk`, { ...header, items });
export const voidSalaryPayment = (salaryPaymentId: number, reason: string) => post<unknown>(`${FIN}/payroll/payments/${salaryPaymentId}/void`, { reason });
export interface SalarySlip { voucherNumber: string; month: number; year: number; schoolName: string; employeeId: string; employeeName: string; designationName: string; salaryAmount: number; amount: number; differenceNote?: string | null; paymentDate: string; paymentMode: string; reference?: string | null }
export const getSalarySlip = (salaryPaymentId: number) => get<SalarySlip>(`${FIN}/payroll/payments/${salaryPaymentId}/slip`);

// ---- expenses and other income
export type FinanceKind = 'EXPENSE' | 'INCOME';
const books = (kind: FinanceKind) => `${FIN}/${kind === 'EXPENSE' ? 'expenses' : 'incomes'}`;
export interface Category { categoryId: number; categoryName: string; isActive: boolean; isTransport?: boolean }
export const getCategories = (kind: FinanceKind) => get<Category[]>(`${FIN}/categories`, { kind });
export const addCategory = (kind: FinanceKind, categoryName: string) => post<unknown>(`${FIN}/categories`, { kind, categoryName });
export const renameCategory = (id: number, categoryName: string) => put<unknown>(`${FIN}/categories/${id}`, { categoryName });
export const toggleCategory = (id: number) => post<unknown>(`${FIN}/categories/${id}/toggle-status`);
export const toggleTransportCategory = (id: number) => post<unknown>(`${FIN}/categories/${id}/toggle-transport`);
export const getFinanceVehicles = () => get<{ vehicleId: number; vehicleLabel: string; registrationNumber: string; isActive: boolean }[]>(`${FIN}/vehicles`);
export interface Entry {
  entryId: number;
  voucherNumber: string;
  date: string;
  categoryName: string;
  amount: number;
  party?: string | null;
  vehicleId?: number | null;
  vehicleName?: string | null;
  description: string;
  paymentMode: string;
  reference?: string | null;
  status: 'Active' | 'Voided';
  voidReason?: string | null;
  canVoid: boolean;
  attachments: { attachmentId: number; fileName: string }[];
}
export const getEntries = (kind: FinanceKind, query: { from?: string; to?: string; search?: string; status?: string; page: number; pageSize: number }) =>
  get<{ items: Entry[]; totalCount: number; activeTotal: number }>(books(kind), query);
export const addEntry = (kind: FinanceKind, body: { date: string; categoryId: number; amount: number; party: string | null; vehicleId: number | null; description: string; paymentMode: string; reference: string | null; requestId: string }) =>
  post<Entry>(books(kind), body);
export const editEntry = (kind: FinanceKind, id: number, body: { description: string; reference: string | null; vehicleId: number | null }) => put<unknown>(`${books(kind)}/${id}`, body);
export const voidEntry = (kind: FinanceKind, id: number, reason: string) => post<unknown>(`${books(kind)}/${id}/void`, { reason });
export const attachBill = (id: number, file: PickedFile) => upload<unknown>(`${FIN}/expenses/${id}/attachments`, file);
export const removeBill = (id: number, attachmentId: number) => post<unknown>(`${FIN}/expenses/${id}/attachments/${attachmentId}/remove`);
export const billPath = (id: number, attachmentId: number) => `${FIN}/expenses/${id}/attachments/${attachmentId}/download`;

// ---- transactions, cash book, reports
export interface LedgerLine { sourceType: string; sourceId: number; voucherNumber: string; date: string; direction: 'IN' | 'OUT'; amount: number; paymentMode: string; categoryName: string; party?: string | null; description?: string | null; status: 'Active' | 'Voided' }
export const getTransactions = (query: { from?: string; to?: string; direction?: string; search?: string; page: number; pageSize: number }) =>
  get<{ items: LedgerLine[]; totalCount: number; moneyIn: number; moneyOut: number; net: number }>(`${FIN}/transactions`, query);
export interface CashBook {
  openingDate?: string | null;
  openingBalance?: number | null;
  cashReceived: number;
  cashPaid: number;
  deposited: number;
  withdrawn: number;
  closingBalance?: number | null;
  entries: LedgerLine[];
  transfers: { transferId: number; voucherNumber: string; direction: 'CASH_TO_BANK' | 'BANK_TO_CASH'; amount: number; status: string; canVoid: boolean }[];
  otherModes: { paymentMode: string; received: number; paid: number }[];
}
export const getCashBook = (date: string) => get<CashBook>(`${FIN}/cashbook`, { date });
export const getFinanceSettings = () => get<{ openingCash?: number | null; openingDate?: string | null; canEdit: boolean }>(`${FIN}/settings`);
export const saveFinanceSettings = (openingCash: number, openingDate: string) => put<unknown>(`${FIN}/settings`, { openingCash, openingDate });
export const addTransfer = (body: { date: string; direction: string; amount: number; reference: string | null; note: string | null; requestId: string }) => post<unknown>(`${FIN}/transfers`, body);
export const voidTransfer = (id: number, reason: string) => post<unknown>(`${FIN}/transfers/${id}/void`, { reason });
export interface FinanceTotals { fees: number; lateFees: number; feeTax: number; otherIncome: number; totalIncome: number; salaries: number | null; expenses: number; refunds: number; totalExpense: number | null; net: number | null }
export interface FinanceSummary { label: string; hasData: boolean; totals: FinanceTotals; months: (FinanceTotals & { month: string })[] | null; categories: { direction: 'IN' | 'OUT'; categoryName: string; amount: number }[] | null }
export const getFinanceSummary = (view: 'financial' | 'academic', year: number, academicYearId?: number) =>
  get<FinanceSummary>(`${FIN}/reports/summary`, view === 'financial' ? { view, year } : { view, academicYearId });
export const getSalaryRegister = (view: 'financial' | 'academic', year: number, academicYearId?: number) =>
  get<{ rows: { salaryPaymentId: number; voucherNumber: string; employeeName: string; month: number; year: number; amount: number; paymentDate: string }[]; totalAmount: number }>(
    `${FIN}/reports/salary-register`,
    view === 'financial' ? { view, year } : { view, academicYearId },
  );
export interface VehicleFigures { students: number; billed: number; collected: number; expenses: number; driverSalary: number; profit: number }
export interface VehicleEarnings { label: string; rows: (VehicleFigures & { vehicleId: number | null; vehicleName: string })[]; total: VehicleFigures }
export type VehiclePeriod = { view: 'month'; month: number; year: number } | { view: 'academic' };
export const getVehicleEarnings = (period: VehiclePeriod) => get<VehicleEarnings>(`${FIN}/reports/vehicle-earnings`, { ...period });
export interface VehicleDetails { students: { studentId: string; name: string; billed: number; collected: number }[]; expenses: { voucherNumber: string; categoryName: string; description: string; amount: number }[]; driverPay: { employeeId: string; name: string; month: string; amount: number }[] }
export const getVehicleDetails = (period: VehiclePeriod, vehicleId: number | null) => get<VehicleDetails>(`${FIN}/reports/vehicle-earnings/details`, { ...period, vehicleId });
