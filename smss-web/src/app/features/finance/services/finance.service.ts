import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce, throwError } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { FeeRefund, FeeRefundPage, FeeRefundRequest, BulkPayResult, CashBook, CashTransfer, CashTransferRequest, FinanceSettings, LedgerFilter, LedgerPage, EmployeeSalary, FinanceCategory, FinanceEntry, FinanceEntryFilter, FinanceEntryPage, FinanceEntryRequest, FinanceKind, FinanceVehicle, VehicleEarnings, VehicleEarningDetails, VehiclePeriod, FinanceDashboard, FinanceSummary, ReportView, SalaryRegister, SalarySlip, PayItem, PaymentHeader, PayrollMonth, SalaryPayment, SalaryRevisionRequest } from '../models/finance.model';

const BASE = '/api/SchoolFinance';
const reportParams = (view: ReportView, year: number, academicYearId?: number): Record<string, string | number> =>
  view === 'financial' ? { view, year } : { view, ...(academicYearId === undefined ? {} : { academicYearId }) };
/** The most lines one transactions export holds (100 server pages). */
export const EXPORT_LIMIT = 10_000;
/** An export that was refused rather than written incomplete; its message is for the user. */
export class ExportRefused extends Error {}

const periodParams = (p: VehiclePeriod): Record<string, string | number> =>
  p.view === 'month' ? { view: p.view, month: p.month, year: p.year } : { view: p.view, ...(p.academicYearId === undefined ? {} : { academicYearId: p.academicYearId }) };
const books = (kind: FinanceKind) => `${BASE}/${kind === 'EXPENSE' ? 'expenses' : 'incomes'}`;

/** The signed-in user's own school only: the server takes the school from the token. */
@Injectable({ providedIn: 'root' })
export class SchoolFinanceService {
  private readonly api = inject(ApiService);

  salary(employeeId: string): Observable<EmployeeSalary> {
    return this.api.get<EmployeeSalary>(`${BASE}/salaries/${encodeURIComponent(employeeId)}`);
  }

  addSalary(employeeId: string, request: SalaryRevisionRequest): Observable<EmployeeSalary> {
    return this.api.post<EmployeeSalary>(`${BASE}/salaries/${encodeURIComponent(employeeId)}`, request);
  }

  voidSalary(salaryId: number, reason: string): Observable<EmployeeSalary> {
    return this.api.post<EmployeeSalary>(`${BASE}/salaries/revisions/${salaryId}/void`, { reason });
  }

  payroll(month: number, year: number): Observable<PayrollMonth> {
    return this.api.get<PayrollMonth>(`${BASE}/payroll`, { month, year });
  }

  pay(header: PaymentHeader, item: PayItem): Observable<SalaryPayment> {
    return this.api.post<SalaryPayment>(`${BASE}/payroll/payments`, { ...header, ...item });
  }

  payBulk(header: PaymentHeader, items: PayItem[]): Observable<BulkPayResult> {
    return this.api.post<BulkPayResult>(`${BASE}/payroll/payments/bulk`, { ...header, items });
  }

  salarySlip(salaryPaymentId: number): Observable<SalarySlip> {
    return this.api.get<SalarySlip>(`${BASE}/payroll/payments/${salaryPaymentId}/slip`);
  }

  categories(kind: FinanceKind): Observable<FinanceCategory[]> {
    return this.api.get<FinanceCategory[]>(`${BASE}/categories`, { kind });
  }

  addCategory(kind: FinanceKind, categoryName: string): Observable<FinanceCategory> {
    return this.api.post<FinanceCategory>(`${BASE}/categories`, { kind, categoryName });
  }

  renameCategory(categoryId: number, categoryName: string): Observable<FinanceCategory> {
    return this.api.put<FinanceCategory>(`${BASE}/categories/${categoryId}`, { categoryName });
  }

  toggleCategory(categoryId: number): Observable<FinanceCategory> {
    return this.api.post<FinanceCategory>(`${BASE}/categories/${categoryId}/toggle-status`);
  }

  toggleTransportCategory(categoryId: number): Observable<FinanceCategory> {
    return this.api.post<FinanceCategory>(`${BASE}/categories/${categoryId}/toggle-transport`);
  }

  vehicles(): Observable<FinanceVehicle[]> {
    return this.api.get<FinanceVehicle[]>(`${BASE}/vehicles`);
  }

  entries(kind: FinanceKind, filter: FinanceEntryFilter): Observable<FinanceEntryPage> {
    const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined && v !== ''));
    return this.api.get<FinanceEntryPage>(books(kind), params);
  }

  addEntry(kind: FinanceKind, request: FinanceEntryRequest): Observable<FinanceEntry> {
    return this.api.post<FinanceEntry>(books(kind), request);
  }

  /** `vehicleId` (expenses only) replaces what is saved, like the reference: null takes the vehicle off. */
  editEntry(kind: FinanceKind, entryId: number, description: string, reference: string | null, vehicleId: number | null = null): Observable<FinanceEntry> {
    return this.api.put<FinanceEntry>(`${books(kind)}/${entryId}`, { description, reference, vehicleId });
  }

  voidEntry(kind: FinanceKind, entryId: number, reason: string): Observable<FinanceEntry> {
    return this.api.post<FinanceEntry>(`${books(kind)}/${entryId}/void`, { reason });
  }

  attachBill(entryId: number, file: File): Observable<FinanceEntry> {
    return this.api.upload<FinanceEntry>(`${BASE}/expenses/${entryId}/attachments`, file);
  }

  downloadBill(entryId: number, attachmentId: number): Observable<Blob> {
    return this.api.download(`${BASE}/expenses/${entryId}/attachments/${attachmentId}/download`);
  }

  removeBill(entryId: number, attachmentId: number): Observable<FinanceEntry> {
    return this.api.post<FinanceEntry>(`${BASE}/expenses/${entryId}/attachments/${attachmentId}/remove`);
  }

  /** `year` is used by the financial view, `academicYearId` by the academic one (none = the school's current year). */
  reportSummary(view: ReportView, year: number, academicYearId?: number): Observable<FinanceSummary> {
    return this.api.get<FinanceSummary>(`${BASE}/reports/summary`, reportParams(view, year, academicYearId));
  }

  salaryRegister(view: ReportView, year: number, academicYearId?: number): Observable<SalaryRegister> {
    return this.api.get<SalaryRegister>(`${BASE}/reports/salary-register`, reportParams(view, year, academicYearId));
  }

  dashboard(): Observable<FinanceDashboard> {
    return this.api.get<FinanceDashboard>(`${BASE}/dashboard`);
  }

  /** The student's refunds, newest first (School Admin and Accountant read; only a School Admin records or voids). */
  refundsOf(studentId: string): Observable<FeeRefundPage> {
    return this.api.get<FeeRefundPage>(`${BASE}/refunds`, { studentId, pageSize: 100 });
  }

  refund(paymentId: number, request: FeeRefundRequest): Observable<FeeRefund> {
    return this.api.post<FeeRefund>(`${BASE}/fee-payments/${paymentId}/refunds`, request);
  }

  voidRefund(refundId: number, reason: string): Observable<FeeRefund> {
    return this.api.post<FeeRefund>(`${BASE}/refunds/${refundId}/void`, { reason });
  }

  transactions(filter: LedgerFilter): Observable<LedgerPage> {
    const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined && v !== '' && v !== false));
    return this.api.get<LedgerPage>(`${BASE}/transactions`, params);
  }

  /** Every line of the filtered list, page by page. Fails (rather than returning part of it) when it is too long or changes while being read. */
  allTransactions(filter: Omit<LedgerFilter, 'page' | 'pageSize'>): Observable<LedgerPage> {
    const page = (n: number) => this.transactions({ ...filter, page: n, pageSize: 100 });
    return page(1).pipe(
      expand((p) => {
        if (p.totalCount > EXPORT_LIMIT) return throwError(() => new ExportRefused(`More than ${EXPORT_LIMIT} lines. Choose a shorter period and export again.`));
        return p.page * p.pageSize < p.totalCount ? page(p.page + 1) : EMPTY;
      }),
      reduce((all: LedgerPage[], p: LedgerPage) => [...all, p], [] as LedgerPage[]),
      map((pages) => {
        const items = pages.flatMap((p) => p.items);
        const total = pages[0].totalCount;
        if (pages.some((p) => p.totalCount !== total) || new Set(items.map((l) => l.sourceType + l.sourceId)).size !== total)
          throw new ExportRefused('The list changed while it was being exported. Please export again.');
        return { ...pages[0], items };
      }),
    );
  }

  vehicleEarnings(period: VehiclePeriod): Observable<VehicleEarnings> {
    return this.api.get<VehicleEarnings>(`${BASE}/reports/vehicle-earnings`, periodParams(period));
  }

  /** `vehicleId` null = the "Not assigned to a vehicle" line. */
  vehicleEarningDetails(period: VehiclePeriod, vehicleId: number | null): Observable<VehicleEarningDetails> {
    return this.api.get<VehicleEarningDetails>(`${BASE}/reports/vehicle-earnings/details`, { ...periodParams(period), ...(vehicleId === null ? {} : { vehicleId }) });
  }

  cashBook(date: string): Observable<CashBook> {
    return this.api.get<CashBook>(`${BASE}/cashbook`, { date });
  }

  settings(): Observable<FinanceSettings> {
    return this.api.get<FinanceSettings>(`${BASE}/settings`);
  }

  saveSettings(openingCash: number, openingDate: string): Observable<FinanceSettings> {
    return this.api.put<FinanceSettings>(`${BASE}/settings`, { openingCash, openingDate });
  }

  addTransfer(request: CashTransferRequest): Observable<CashTransfer> {
    return this.api.post<CashTransfer>(`${BASE}/transfers`, request);
  }

  voidTransfer(transferId: number, reason: string): Observable<CashTransfer> {
    return this.api.post<CashTransfer>(`${BASE}/transfers/${transferId}/void`, { reason });
  }

  voidPayment(salaryPaymentId: number, reason: string): Observable<SalaryPayment> {
    return this.api.post<SalaryPayment>(`${BASE}/payroll/payments/${salaryPaymentId}/void`, { reason });
  }
}
