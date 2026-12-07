import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { BulkPayResult, EmployeeSalary, PayItem, PaymentHeader, PayrollMonth, SalaryPayment, SalaryRevisionRequest } from '../models/finance.model';

const BASE = '/api/SchoolFinance';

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

  voidPayment(salaryPaymentId: number, reason: string): Observable<SalaryPayment> {
    return this.api.post<SalaryPayment>(`${BASE}/payroll/payments/${salaryPaymentId}/void`, { reason });
  }
}
