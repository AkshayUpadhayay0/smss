import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { ROLES, canAccess } from '../../../core/config/route-roles';
import { ToastService } from '../../../core/services/toast.service';
import { clearSessions, makeUser, seedSession } from '../../../core/testing/auth-test-utils';
import { CashBook, LedgerLine, LedgerPage, PayrollMonth, SalaryPayment } from '../models/finance.model';
import { CashBookPageComponent } from '../pages/cash-book-page/cash-book-page.component';
import { PayrollPageComponent } from '../pages/payroll-page/payroll-page.component';
import { TransactionsPageComponent } from '../pages/transactions-page/transactions-page.component';
import { cashBookCsv, payrollCsv, transactionsCsv } from './finance-ledger-csv';

const API = environment.apiUrl;
const BASE = `${API}/api/SchoolFinance`;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const rows = (csv: string) => csv.replace(/^﻿/, '').split('\r\n');

const line = (over: Partial<LedgerLine> = {}): LedgerLine => ({
  sourceType: 'EXPENSE', sourceId: 1, voucherNumber: 'EXP-1', date: '2026-12-01', direction: 'OUT', amount: 120.4, paymentMode: 'Cash', categoryName: '=Rent',
  party: '@Vendor', description: 'December, "block A"', status: 'Active', recordedByName: 'Meena', ...over,
});
const page = (over: Partial<LedgerPage> = {}): LedgerPage => ({
  from: '2026-12-01', to: '2026-12-08', items: [line()], totalCount: 1, page: 1, pageSize: 25, moneyIn: 0, moneyOut: 120.4, net: -120.4, byType: [], voidedAfterPeriodCount: 0, ...over,
});
const book = (over: Partial<CashBook> = {}): CashBook => ({
  date: '2026-12-08', openingDate: '2026-04-01', openingBalance: 1000, cashReceived: 500, cashPaid: 120.4, deposited: 200, withdrawn: 0, closingBalance: 1179.6,
  entries: [line({ sourceType: 'FEE', direction: 'IN', amount: 500, voucherNumber: 'RCP-1' }), line()],
  transfers: [
    { transferId: 1, voucherNumber: 'TRF-1', date: '2026-12-08', direction: 'CASH_TO_BANK', amount: 200, status: 'Active', canVoid: false },
    { transferId: 2, voucherNumber: 'TRF-2', date: '2026-12-08', direction: 'BANK_TO_CASH', amount: 50, status: 'Voided', voidReason: 'typo', canVoid: false },
  ],
  otherModes: [], ...over,
});
const payment = (over: Partial<SalaryPayment> = {}): SalaryPayment => ({
  salaryPaymentId: 7, voucherNumber: 'SAL-2', amount: 900, salaryAmount: 1000, differenceNote: 'two days unpaid', paymentDate: '2026-12-02', paymentMode: 'UPI', status: 'Active', canVoid: false, ...over,
});
const payroll: PayrollMonth = {
  month: 11, year: 2026, paidCount: 1, paidAmount: 900, unpaidCount: 0, unpaidAmount: 0, salaryNotSetCount: 1, voidedAfterMonthCount: 0,
  rows: [
    {
      employeeId: 'E1', employeeName: '+Asha', designationName: 'Teacher', status: 'Paid', salaryAmount: 1000, canPay: false, isOwn: false, notices: [], payment: payment(),
      voidedPayments: [payment({ salaryPaymentId: 6, voucherNumber: 'SAL-1', amount: 1000, status: 'Voided', voidReason: 'wrong amount' })],
    },
    { employeeId: 'E2', employeeName: 'Ravi', designationName: 'Clerk', status: 'NotSet', canPay: false, isOwn: false, notices: [], voidedPayments: [] },
  ],
};

describe('finance ledger CSV contents', () => {
  it('transactions: money as plain numbers, typed text defused, a voided amount outside In and Out, totals as on screen', () => {
    const out = rows(transactionsCsv(page({ items: [line(), line({ sourceId: 2, voucherNumber: 'EXP-2', amount: 77, status: 'Voided', voidReason: 'duplicate' })] })));
    expect(out[0]).toBe('"Date","Voucher / receipt","Type","Category","Party","Description","Mode","Reference","In","Out","Voided amount","Void reason","Recorded by"');
    expect(out[1]).toBe('"2026-12-01","EXP-1","Expense","\'=Rent","\'@Vendor","December, ""block A""","Cash","","",120.40,"","","Meena"');
    expect(out[2]).toContain('"","",77.00,"duplicate"');
    expect(out[3]).toBe('"Total","","","","","","","",0.00,120.40,"","",""');
    expect(out).toHaveLength(4);
  });

  it('cash book: the balances, then every entry and bank entry; an unknown balance is words, never 0', () => {
    const out = rows(cashBookCsv(book()));
    expect(out.slice(0, 7)).toEqual([
      '"Cash book","2026-12-08"', '"Opening balance",1000.00', '"Cash received",500.00', '"Cash paid",120.40', '"Deposited to bank",200.00', '"Withdrawn from bank",0.00', '"Closing balance",1179.60',
    ]);
    expect(out[9]).toContain('"RCP-1","Fees"');
    expect(out[11]).toContain('"TRF-1","Deposited to bank"');
    expect(out[11]).toContain('"",200.00,""');
    expect(out[12]).toContain('"","",50.00,"typo"');
    expect(out).toHaveLength(13);
    const unknown = rows(cashBookCsv(book({ openingBalance: null, closingBalance: null })));
    expect(unknown[1]).toBe('"Opening balance","Not available"');
    expect(unknown[6]).toBe('"Closing balance","Not available"');
  });

  it('payroll: one line per employee and per voided payment; the Paid total counts only live payments', () => {
    const out = rows(payrollCsv(payroll));
    expect(out[1]).toBe('"November 2026","E1","\'+Asha","Teacher","Paid",1000.00,900.00,"","2026-12-02","SAL-2","UPI","","two days unpaid"');
    expect(out[2]).toBe('"November 2026","E1","\'+Asha","Teacher","Voided","","",1000.00,"2026-12-02","SAL-1","UPI","","wrong amount"');
    expect(out[3]).toBe('"November 2026","E2","Ravi","Clerk","Salary not set","","","","","","","",""');
    expect(out[4]).toBe('"Total","","","","","",900.00,"","","","","",""');
  });

  it('the three screens (and so their exports) are for School Admin and Accountant only', () => {
    for (const route of ['/finance/transactions', '/finance/cash-book', '/finance/payroll']) {
      for (const role of [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT]) expect(canAccess(route, [role])).toBe(true);
      for (const role of [ROLES.PRINCIPAL, ROLES.TEACHER, ROLES.STUDENT, ROLES.GUARDIAN, ROLES.SUPER_ADMIN, ROLES.ADMISSION_STAFF]) expect(canAccess(route, [role])).toBe(false);
    }
  });
});

describe('finance export buttons', () => {
  let http: HttpTestingController;
  let files: { name: string; blob: Blob }[];
  let pending: Blob | null;
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL, click: HTMLAnchorElement.prototype.click };

  beforeEach(() => {
    files = [];
    pending = null;
    URL.createObjectURL = (b) => {
      pending = b as Blob;
      return 'blob:x';
    };
    URL.revokeObjectURL = () => undefined;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      files.push({ name: this.download, blob: pending! });
    };
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', roles: ['Accountant'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke;
    HTMLAnchorElement.prototype.click = original.click;
    http.verify();
    clearSessions();
  });

  const read = (b: Blob) =>
    new Promise<string>((done) => {
      const r = new FileReader();
      r.onload = () => done(String(r.result));
      r.readAsText(b);
    });
  function open<T>(component: Type<T>): { fixture: ComponentFixture<T>; click: (name: string) => void; button: (name: string) => HTMLButtonElement | null } {
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    const button = (name: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-export="${name}"] button`);
    return { fixture, button, click: (name) => button(name)!.click() };
  }
  const asked = (path: string) => http.expectOne((r) => r.url === `${BASE}/${path}`);
  const many = (from: number, count: number) => Array.from({ length: count }, (_, i) => line({ sourceId: from + i, voucherNumber: `EXP-${from + i}` }));

  it('transactions: reads every page of the list on screen, with its filters, and writes one file', async () => {
    const t = open(TransactionsPageComponent);
    asked('transactions').flush(env(page({ items: many(1, 25), totalCount: 150 })));
    t.fixture.detectChanges();
    t.click('transactions');
    for (const n of [1, 2]) {
      const request = asked('transactions');
      expect(request.request.params.get('page')).toBe(String(n));
      expect(request.request.params.get('pageSize')).toBe('100');
      expect(request.request.params.get('from')).not.toBeNull();
      request.flush(env(page({ items: n === 1 ? many(1, 100) : many(101, 50), totalCount: 150, page: n, pageSize: 100 })));
    }
    expect(files.map((f) => f.name)).toEqual(['transactions-2026-12-01-to-2026-12-08.csv']);
    const out = rows(await read(files[0].blob));
    expect(out).toHaveLength(152); // heading, 150 lines, total
    expect(out[150]).toContain('"EXP-150"');
  });

  it('transactions: writes nothing when the list changes while being read, or is too long', () => {
    const errors: string[] = [];
    TestBed.inject(ToastService).error = ((m: string) => errors.push(m)) as unknown as ToastService['error'];
    const t = open(TransactionsPageComponent);
    asked('transactions').flush(env(page({ items: many(1, 25), totalCount: 150 })));
    t.fixture.detectChanges();
    t.click('transactions');
    asked('transactions').flush(env(page({ items: many(1, 100), totalCount: 150, page: 1, pageSize: 100 })));
    asked('transactions').flush(env(page({ items: many(100, 50), totalCount: 150, page: 2, pageSize: 100 }))); // line 100 again: one was added
    t.fixture.detectChanges();
    t.click('transactions');
    asked('transactions').flush(env(page({ items: many(1, 100), totalCount: 10_001, page: 1, pageSize: 100 })));
    expect(files).toEqual([]);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('changed while it was being exported');
    expect(errors[1]).toContain('Choose a shorter period');
  });

  it('cash book and payroll export what is on screen, and offer nothing before it has loaded', async () => {
    const c = open(CashBookPageComponent);
    expect(c.button('cashbook')).toBeNull();
    asked('settings').flush(env({ openingCash: 1000, openingDate: '2026-04-01', canEdit: false }));
    asked('cashbook').flush(env(book()));
    c.fixture.detectChanges();
    c.click('cashbook');

    const p = open(PayrollPageComponent);
    expect(p.button('payroll')).toBeNull();
    asked('payroll').flush(env(payroll));
    p.fixture.detectChanges();
    p.click('payroll');

    expect(files.map((f) => f.name)).toEqual(['cash-book-2026-12-08.csv', 'payroll-2026-11.csv']);
    expect(await read(files[0].blob)).toContain('"TRF-1"');
    expect(await read(files[1].blob)).toContain('"SAL-2"');
  });
});
