/** School finance shapes (api/SchoolFinance): the only responses that carry a school employee's salary. */
export interface SalaryRevision {
  salaryId: number;
  monthlyAmount: number;
  effectiveFrom: string;
  note?: string | null;
  status: 'Active' | 'Voided';
  recordedByName?: string | null;
  createdAt: string;
  voidedByName?: string | null;
  voidedAt?: string | null;
  voidReason?: string | null;
}

export interface EmployeeSalary {
  employeeId: string;
  employeeName: string;
  dateOfJoining: string;
  /** In force today; null = salary not set. */
  current?: SalaryRevision | null;
  upcoming?: SalaryRevision | null;
  history: SalaryRevision[];
}

export interface SalaryRevisionRequest {
  monthlyAmount: number;
  effectiveFrom: string | null;
  note: string | null;
}

export interface SalaryPayment {
  salaryPaymentId: number;
  voucherNumber: string;
  amount: number;
  salaryAmount: number;
  differenceNote?: string | null;
  paymentDate: string;
  paymentMode: string;
  reference?: string | null;
  remarks?: string | null;
  status: 'Active' | 'Voided';
  recordedByName?: string | null;
  voidedByName?: string | null;
  voidedAt?: string | null;
  voidReason?: string | null;
  canVoid: boolean;
}

export type PayrollStatus = 'Paid' | 'Unpaid' | 'NotSet' | 'Blocked';

export interface PayrollRow {
  employeeId: string;
  employeeName: string;
  designationName: string;
  status: PayrollStatus;
  salaryAmount?: number | null;
  canPay: boolean;
  blockedReason?: string | null;
  isOwn: boolean;
  notices: string[];
  payment?: SalaryPayment | null;
  voidedPayments: SalaryPayment[];
}

export interface PayrollMonth {
  month: number;
  year: number;
  rows: PayrollRow[];
  paidCount: number;
  paidAmount: number;
  unpaidCount: number;
  unpaidAmount: number;
  salaryNotSetCount: number;
  voidedAfterMonthCount: number;
}

export interface PaymentHeader {
  month: number;
  year: number;
  paymentDate: string;
  paymentMode: string;
  reference: string | null;
}

export interface PayItem {
  employeeId: string;
  amount: number;
  differenceNote: string | null;
}

export interface BulkPayResult {
  paidCount: number;
  failedCount: number;
  results: { employeeId: string; paid: boolean; message: string; voucherNumber?: string | null }[];
}

export const PAYMENT_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque'] as const;
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

/** Today in the browser's own time zone, as yyyy-MM-dd. */
export const localToday = (): string => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// ---- expenses and other income

export type FinanceKind = 'EXPENSE' | 'INCOME';
export const FINANCE_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Online'] as const;

export interface FinanceCategory {
  categoryId: number;
  kind: FinanceKind;
  categoryName: string;
  isActive: boolean;
  /** Expense categories only: a transport cost. */
  isTransport?: boolean;
}

/** A bus an expense can be marked for. */
export interface FinanceVehicle {
  vehicleId: number;
  vehicleLabel: string;
  registrationNumber: string;
  isActive: boolean;
}

export interface FinanceAttachment {
  attachmentId: number;
  fileName: string;
  contentType: string;
  fileSize: number;
}

export interface FinanceEntry {
  entryId: number;
  voucherNumber: string;
  date: string;
  categoryId: number;
  categoryName: string;
  amount: number;
  party?: string | null;
  vehicleId?: number | null;
  vehicleName?: string | null;
  description: string;
  paymentMode: string;
  reference?: string | null;
  status: 'Active' | 'Voided';
  recordedByName?: string | null;
  voidedByName?: string | null;
  voidReason?: string | null;
  canVoid: boolean;
  attachments: FinanceAttachment[];
}

export interface FinanceEntryPage {
  items: FinanceEntry[];
  totalCount: number;
  page: number;
  pageSize: number;
  activeTotal: number;
}

export interface FinanceEntryRequest {
  date: string;
  categoryId: number;
  amount: number;
  party: string | null;
  vehicleId: number | null;
  description: string;
  paymentMode: string;
  reference: string | null;
  requestId: string;
}

export interface FinanceEntryFilter {
  from?: string;
  to?: string;
  categoryId?: string;
  mode?: string;
  status?: string;
  search?: string;
  page: number;
  pageSize: number;
}

// ---- transactions and cash book

export type LedgerType = 'FEE' | 'LATE_FEE' | 'FEE_TAX' | 'SALARY' | 'EXPENSE' | 'INCOME' | 'REFUND';
export const LEDGER_TYPE_LABEL: Record<LedgerType, string> = { FEE: 'Fees', LATE_FEE: 'Late fee', FEE_TAX: 'Tax on fees', SALARY: 'Salary', EXPENSE: 'Expense', INCOME: 'Other income', REFUND: 'Fee refund' };

export interface LedgerLine {
  sourceType: LedgerType;
  sourceId: number;
  voucherNumber: string;
  date: string;
  direction: 'IN' | 'OUT';
  amount: number;
  paymentMode: string;
  reference?: string | null;
  categoryName: string;
  party?: string | null;
  description?: string | null;
  status: 'Active' | 'Voided';
  voidReason?: string | null;
  recordedByName?: string | null;
}

export interface LedgerPage {
  from: string;
  to: string;
  items: LedgerLine[];
  totalCount: number;
  page: number;
  pageSize: number;
  moneyIn: number;
  moneyOut: number;
  net: number;
  byType: { sourceType: LedgerType; direction: 'IN' | 'OUT'; amount: number; count: number }[];
  voidedAfterPeriodCount: number;
}

export interface LedgerFilter {
  from?: string;
  to?: string;
  type?: string;
  direction?: string;
  mode?: string;
  search?: string;
  includeVoided?: boolean;
  page: number;
  pageSize: number;
}

export type TransferDirection = 'CASH_TO_BANK' | 'BANK_TO_CASH';

export interface CashTransfer {
  transferId: number;
  voucherNumber: string;
  date: string;
  direction: TransferDirection;
  amount: number;
  reference?: string | null;
  note?: string | null;
  status: 'Active' | 'Voided';
  recordedByName?: string | null;
  voidReason?: string | null;
  canVoid: boolean;
}

export interface CashBook {
  date: string;
  openingDate?: string | null;
  openingBalance?: number | null;
  cashReceived: number;
  cashPaid: number;
  deposited: number;
  withdrawn: number;
  closingBalance?: number | null;
  entries: LedgerLine[];
  transfers: CashTransfer[];
  otherModes: { paymentMode: string; received: number; paid: number }[];
}

export interface FinanceSettings {
  openingCash?: number | null;
  openingDate?: string | null;
  canEdit: boolean;
}

export interface CashTransferRequest {
  date: string;
  direction: TransferDirection;
  amount: number;
  reference: string | null;
  note: string | null;
  requestId: string;
}

// ---------------------------------------------------------------- fee refunds (stage 6)
/** A refund is money paid back for a fee payment: its own money-out entry. It never changes the payment, its receipt or the student's dues. */
export interface FeeRefund {
  refundId: number;
  voucherNumber: string;
  paymentId: number;
  receiptNumber: string;
  paymentAmount: number;
  studentId: string;
  studentName?: string | null;
  admissionNumber?: string | null;
  amount: number;
  date: string;
  paymentMode: string;
  reference?: string | null;
  reason: string;
  status: 'Active' | 'Voided';
  recordedByName?: string | null;
  createdAt: string;
  voidedByName?: string | null;
  voidedAt?: string | null;
  voidReason?: string | null;
  /** What can still be refunded on the payment after this refund. */
  paymentRefundable: number;
}

export interface FeeRefundPage {
  items: FeeRefund[];
  totalCount: number;
  page: number;
  pageSize: number;
  activeTotal: number;
}

export interface FeeRefundRequest {
  amount: number;
  date: string;
  paymentMode: string;
  reference: string | null;
  reason: string;
  requestId: string;
}

// ---------------------------------------------------------------- reports (stage 5)
export type ReportView = 'financial' | 'academic';

export interface FinanceTotals {
  fees: number;
  lateFees: number;
  feeTax: number;
  otherIncome: number;
  totalIncome: number;
  /** salaries, totalExpense and net are null together: a Principal's report for a period with fewer than 3 salary payments. */
  salaries: number | null;
  expenses: number;
  /** Fee money paid back (money out). Shown to a Principal too: it holds no salary. */
  refunds: number;
  totalExpense: number | null;
  net: number | null;
}

export interface FinanceMonth extends FinanceTotals {
  month: string;
}

export interface FinanceCategoryTotal {
  sourceType: LedgerType;
  direction: 'IN' | 'OUT';
  categoryName: string;
  amount: number;
  count: number;
}

export interface FinancePeriod {
  view: ReportView;
  label: string;
  academicYearId?: number | null;
  from: string;
  to: string;
  voidedLaterCount: number;
  voidedLaterMonths: string[];
}

export interface FinanceSummary extends FinancePeriod {
  /** False for a totals-only reader (the Principal): months and categories are then null. */
  detailed: boolean;
  hasData: boolean;
  totals: FinanceTotals;
  months: FinanceMonth[] | null;
  categories: FinanceCategoryTotal[] | null;
}

export interface SalaryRegisterRow {
  salaryPaymentId: number;
  paymentDate: string;
  voucherNumber: string;
  employeeId: string;
  employeeName: string;
  designationName: string;
  month: number;
  year: number;
  salaryAmount: number;
  amount: number;
  differenceNote?: string | null;
  paymentMode: string;
  reference?: string | null;
}

export interface SalaryRegister extends FinancePeriod {
  rows: SalaryRegisterRow[];
  totalAmount: number;
}

export interface FinanceDashboard {
  today: string;
  todayIn?: number | null;
  todayOut?: number | null;
  monthIn?: number | null;
  monthOut?: number | null;
  monthNet?: number | null;
  cashInHand?: number | null;
  unpaidSalaryCount?: number | null;
  unpaidSalaryAmount?: number | null;
  salaryNotSetCount?: number | null;
  partsUnavailable: ('money' | 'cash' | 'salaries')[];
}

/** The year the April-to-March financial year holding `today` (yyyy-MM-dd) starts in. */
export function financialYearOf(today: string): number {
  const [y, m] = today.split('-').map(Number);
  return m >= 4 ? y : y - 1;
}

export const financialYearLabel = (start: number): string => `FY ${start}-${String((start + 1) % 100).padStart(2, '0')}`;

/** "April 2026" from a yyyy-MM-dd date. */
export const monthLabel = (date: string): string => `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

export interface SalarySlip {
  salaryPaymentId: number;
  voucherNumber: string;
  month: number;
  year: number;
  schoolName: string;
  schoolAddress?: string | null;
  schoolPhone?: string | null;
  schoolEmail?: string | null;
  employeeId: string;
  employeeName: string;
  designationName: string;
  dateOfJoining: string;
  salaryAmount: number;
  amount: number;
  differenceNote?: string | null;
  paymentDate: string;
  paymentMode: string;
  reference?: string | null;
}

const iso = (y: number, m: number, d: number): string => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/** Quick periods, counted from `today` (yyyy-MM-dd). The financial year runs April to March. */
export function periodOf(preset: 'today' | 'month' | 'last-month' | 'financial-year', today: string): { from: string; to: string } {
  const [y, m] = today.split('-').map(Number);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'month':
      return { from: iso(y, m - 1, 1), to: today };
    case 'last-month':
      return { from: iso(y, m - 2, 1), to: iso(y, m - 1, 0) };
    case 'financial-year':
      return { from: iso(m >= 4 ? y : y - 1, 3, 1), to: today };
  }
}

// ---------------------------------------------------------------- vehicle earnings (Docs/vehicle-earnings-design.md)
export interface VehicleFigures {
  students: number;
  billed: number;
  collected: number;
  expenses: number;
  driverSalary: number;
  profit: number;
}

export interface VehicleEarningRow extends VehicleFigures {
  /** Null = "Not assigned to a vehicle". */
  vehicleId: number | null;
  vehicleName: string;
}

export interface VehicleEarnings {
  label: string;
  from: string;
  to: string;
  rows: VehicleEarningRow[];
  total: VehicleFigures;
  months: (VehicleFigures & { month: string })[];
}

export interface VehicleEarningDetails {
  vehicleId: number | null;
  vehicleName: string;
  label: string;
  students: { studentId: string; name: string; billed: number; collected: number }[];
  expenses: { date: string; voucherNumber: string; categoryName: string; description: string; amount: number }[];
  driverPay: { employeeId: string; name: string; month: string; amount: number }[];
}

export type VehiclePeriod = { view: 'month'; month: number; year: number } | { view: 'academic'; academicYearId?: number };
