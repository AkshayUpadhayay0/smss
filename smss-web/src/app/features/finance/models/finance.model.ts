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

export type LedgerType = 'FEE' | 'LATE_FEE' | 'FEE_TAX' | 'SALARY' | 'EXPENSE' | 'INCOME';
export const LEDGER_TYPE_LABEL: Record<LedgerType, string> = { FEE: 'Fees', LATE_FEE: 'Late fee', FEE_TAX: 'Tax on fees', SALARY: 'Salary', EXPENSE: 'Expense', INCOME: 'Other income' };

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
