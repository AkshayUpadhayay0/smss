import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { BulkPayResult, CashBook, CashTransfer, CashTransferRequest, FinanceSettings, LedgerFilter, LedgerPage, EmployeeSalary, FinanceCategory, FinanceEntry, FinanceEntryFilter, FinanceEntryPage, FinanceEntryRequest, FinanceKind, FinanceDashboard, FinanceSummary, ReportView, SalaryRegister, SalarySlip, PayItem, PaymentHeader, PayrollMonth, SalaryPayment, SalaryRevisionRequest } from '../models/finance.model';

const BASE = '/api/SchoolFinance';
const reportParams = (view: ReportView, year: number, academicYearId?: number): Record<string, string | number> =>
  view === 'financial' ? { view, year } : { view, ...(academicYearId === undefined ? {} : { academicYearId }) };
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

  entries(kind: FinanceKind, filter: FinanceEntryFilter): Observable<FinanceEntryPage> {
    const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined && v !== ''));
    return this.api.get<FinanceEntryPage>(books(kind), params);
  }

  addEntry(kind: FinanceKind, request: FinanceEntryRequest): Observable<FinanceEntry> {
    return this.api.post<FinanceEntry>(books(kind), request);
  }

  editEntry(kind: FinanceKind, entryId: number, description: string, reference: string | null): Observable<FinanceEntry> {
    return this.api.put<FinanceEntry>(`${books(kind)}/${entryId}`, { description, reference });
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

  transactions(filter: LedgerFilter): Observable<LedgerPage> {
    const params = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined && v !== '' && v !== false));
    return this.api.get<LedgerPage>(`${BASE}/transactions`, params);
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
