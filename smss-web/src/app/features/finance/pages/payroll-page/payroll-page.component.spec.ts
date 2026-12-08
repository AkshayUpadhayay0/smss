import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ROLES, canAccess } from '../../../../core/config/route-roles';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { visibleNav } from '../../../../layouts/main-layout/nav.config';
import { PayrollRow } from '../../models/finance.model';
import { PayrollPageComponent } from './payroll-page.component';

const API = environment.apiUrl;
const env = <T>(data: T, statusCode = 200) => ({ status: true, statusCode, message: 'ok', data });
const row = (id: string, over: Partial<PayrollRow> = {}): PayrollRow => ({
  employeeId: id, employeeName: `Name ${id}`, designationName: 'Teacher', status: 'Unpaid', salaryAmount: 20000, canPay: true,
  blockedReason: null, isOwn: false, notices: [], payment: null, voidedPayments: [], ...over,
});
const PAID = row('E3', {
  status: 'Paid', canPay: false,
  payment: { salaryPaymentId: 7, voucherNumber: 'SAL-2026-0001', amount: 20000, salaryAmount: 20000, paymentDate: '2026-12-01', paymentMode: 'Cash', status: 'Active', canVoid: true },
});
const month = (rows: PayrollRow[]) => ({ month: 12, year: 2026, rows, paidCount: 0, paidAmount: 0, unpaidCount: 0, unpaidAmount: 0, salaryNotSetCount: 0, voidedAfterMonthCount: 0 });

describe('PayrollPageComponent', () => {
  let fixture: ComponentFixture<PayrollPageComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>;
  const tr = (id: string) => el().querySelector(`tr[data-employee="${id}"]`)!;
  const button = (root: Element, label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  const list = () => http.expectOne((r) => r.url === `${API}/api/SchoolFinance/payroll`);

  function open(rows: PayrollRow[], roles = ['School Admin']) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PayrollPageComponent);
    fixture.detectChanges();
    list().flush(env(month(rows)));
    fixture.detectChanges();
  }
  afterEach(() => { http.verify(); clearSessions(); });

  it('shows each status; only a payable row can be selected or paid', () => {
    open([row('E1'), row('E2', { status: 'NotSet', salaryAmount: null, canPay: false }), PAID]);
    expect(tr('E2').textContent).toContain('Salary not set');
    expect(tr('E2').querySelector('input')).toBeNull();
    expect(button(tr('E2'), 'Mark paid')).toBeUndefined();
    expect(button(tr('E1'), 'Mark paid')).toBeDefined();
    expect(tr('E3').textContent).toContain('SAL-2026-0001');
    expect(button(tr('E3'), 'Void')).toBeDefined();
  });

  it('an Accountant cannot revise salaries, and sees why their own row cannot be paid', () => {
    open([row('E1', { isOwn: true, canPay: false, blockedReason: "You can't mark your own salary as paid. Ask the School Admin." })], ['Accountant']);
    expect(tr('E1').textContent).toContain('your own salary');
    expect(button(tr('E1'), 'Mark paid')).toBeUndefined();
    expect(button(tr('E1'), 'Revise salary')).toBeUndefined();
  });

  it('marks one salary paid and reloads; a different amount needs a note first', () => {
    open([row('E1')]);
    button(tr('E1'), 'Mark paid')!.click();
    fixture.detectChanges();
    const modal = () => el().querySelector('app-pay-salary-modal')!;
    const submit = () => { button(modal(), 'Mark paid')!.click(); fixture.detectChanges(); };

    const pay = fixture.debugElement.query((d) => d.name === 'app-pay-salary-modal').componentInstance as Record<string, any>;
    pay['header'].patchValue({ paymentMode: 'Cash' });
    pay['lines'][0].amount.setValue(15000);
    submit();
    http.expectNone(`${API}/api/SchoolFinance/payroll/payments`);

    pay['lines'][0].note.setValue('Joined mid month');
    submit();
    const req = http.expectOne(`${API}/api/SchoolFinance/payroll/payments`);
    expect(req.request.body).toMatchObject({ employeeId: 'E1', month: 12, year: 2026, amount: 15000, paymentMode: 'Cash', differenceNote: 'Joined mid month' });
    req.flush(env({ voucherNumber: 'SAL-2026-0002' }, 201));
    list().flush(env(month([row('E1')])));
  });

  it('bulk: pays the selected rows and shows the result of every one, partial failure included', () => {
    open([row('E1'), row('E2')]);
    cmp()['toggleAll']();
    cmp()['paySelected']();
    fixture.detectChanges();
    const pay = fixture.debugElement.query((d) => d.name === 'app-pay-salary-modal').componentInstance as Record<string, any>;
    pay['header'].patchValue({ paymentMode: 'UPI' });
    pay['submit']();
    const req = http.expectOne(`${API}/api/SchoolFinance/payroll/payments/bulk`);
    expect(req.request.body.items.map((i: { employeeId: string }) => i.employeeId)).toEqual(['E1', 'E2']);
    req.flush(env({ paidCount: 1, failedCount: 1, results: [{ employeeId: 'E1', paid: true, message: 'ok', voucherNumber: 'SAL-2026-0003' }, { employeeId: 'E2', paid: false, message: 'Already marked paid.' }] }));
    list().flush(env(month([row('E2')])));
    fixture.detectChanges();
    const text = el().querySelector('app-pay-salary-modal')!.textContent ?? '';
    for (const t of ['1 marked paid, 1 not paid', 'Name E1: paid, voucher SAL-2026-0003', 'Name E2: Already marked paid.']) expect(text).toContain(t);
  });

  it('voiding sends the reason and reloads', () => {
    open([PAID]);
    button(tr('E3'), 'Void')!.click();
    fixture.detectChanges();
    cmp()['confirmVoid']('Wrong month');
    const req = http.expectOne(`${API}/api/SchoolFinance/payroll/payments/7/void`);
    expect(req.request.body).toEqual({ reason: 'Wrong month' });
    req.flush(env({ voucherNumber: 'SAL-2026-0001' }));
    list().flush(env(month([row('E3')])));
  });

  it('only the School Admin and the Accountant reach payroll, in the route rules and the menu', () => {
    for (const role of Object.values(ROLES)) {
      const allowed = role === ROLES.SCHOOL_ADMIN || role === ROLES.ACCOUNTANT;
      expect([role, canAccess('/finance/payroll', [role])]).toEqual([role, allowed]);
      expect([role, JSON.stringify(visibleNav([role])).includes('/finance/payroll')]).toEqual([role, allowed]);
    }
  });
});

describe('PayrollPageComponent salary slip', () => {
  it('offers a slip on a paid row only, and opens it for that payment', () => {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['Accountant'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PayrollPageComponent);
    fixture.detectChanges();
    const voided = row('E4', { voidedPayments: [{ ...PAID.payment!, salaryPaymentId: 9, status: 'Voided', canVoid: false }] });
    http.expectOne((r) => r.url === `${API}/api/SchoolFinance/payroll`).flush(env(month([row('E1'), PAID, voided])));
    fixture.detectChanges();
    const buttons = (id: string) => [...fixture.nativeElement.querySelectorAll(`tr[data-employee="${id}"] button`)] as HTMLButtonElement[];
    const slip = (id: string) => buttons(id).find((b) => b.textContent?.trim() === 'Salary slip');
    expect(slip('E1')).toBeUndefined();
    expect(slip('E4')).toBeUndefined();   // its only payment was voided
    slip('E3')!.click();
    fixture.detectChanges();
    http.expectOne(`${API}/api/SchoolFinance/payroll/payments/7/slip`);
    http.verify();
    clearSessions();
  });
});
