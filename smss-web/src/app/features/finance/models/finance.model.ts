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
