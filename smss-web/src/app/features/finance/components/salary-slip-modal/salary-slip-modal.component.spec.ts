import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { environment } from '../../../../../environments/environment';
import { SalarySlip } from '../../models/finance.model';
import { salarySlipHtml } from '../../utils/salary-slip-print';
import { SalarySlipModalComponent } from './salary-slip-modal.component';

const SLIP: SalarySlip = {
  salaryPaymentId: 7, voucherNumber: 'SAL-2026-0007', month: 4, year: 2026,
  schoolName: 'Green <b>Hill</b> School', schoolAddress: 'Road 1', schoolPhone: '9876500000', schoolEmail: 'office@x.test',
  employeeId: 'GHS001EM001', employeeName: 'Asha "A" Rao', designationName: 'Teacher', dateOfJoining: '2021-04-01',
  salaryAmount: 20000, amount: 18500.5, differenceNote: '<script>x</script> two days unpaid', paymentDate: '2026-05-02', paymentMode: 'UPI', reference: 'U1',
};

describe('salary slip', () => {
  it('prints the school header, the one month and the locked amounts, with every typed value escaped', () => {
    const html = salarySlipHtml(SLIP);
    for (const s of ['Road 1', '9876500000 · office@x.test', 'April 2026', 'SAL-2026-0007', 'GHS001EM001', '20,000', '18,500.5', '02 May 2026', '01 Apr 2021', 'UPI (U1)']) expect(html).toContain(s);
    expect(html).toContain('Green &lt;b&gt;Hill&lt;/b&gt; School');
    expect(html).toContain('Asha &quot;A&quot; Rao');
    expect(html).not.toContain('<script>');
  });

  it('shows the slip for its payment and opens one print window', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(SalarySlipModalComponent);
    fixture.componentRef.setInput('salaryPaymentId', 7);
    fixture.detectChanges();
    http.expectOne(`${environment.apiUrl}/api/SchoolFinance/payroll/payments/7/slip`).flush({ status: true, statusCode: 200, message: 'ok', data: SLIP });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('April 2026');
    expect(el.textContent).toContain('18,500.5');

    const written: string[] = [];
    const open = vi.spyOn(window, 'open').mockReturnValue({ document: { open: () => undefined, write: (h: string) => written.push(h), close: () => undefined }, focus: () => undefined, print: () => undefined } as unknown as Window);
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Print'))!.click();
    expect(open).toHaveBeenCalledOnce();
    expect(written[0]).toContain('SAL-2026-0007');
    open.mockRestore();
    http.verify();
  });

  it('a refused slip (voided) shows an error and cannot be printed', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(SalarySlipModalComponent);
    fixture.componentRef.setInput('salaryPaymentId', 8);
    fixture.detectChanges();
    http.expectOne(`${environment.apiUrl}/api/SchoolFinance/payroll/payments/8/slip`).flush({ status: false, statusCode: 409, message: 'voided', data: null }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('could not be loaded');
    expect([...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Print'))!.disabled).toBe(true);
  });
});
