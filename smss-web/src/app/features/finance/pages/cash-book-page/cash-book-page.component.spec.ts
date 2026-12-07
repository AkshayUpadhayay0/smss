import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ROLES, canAccess } from '../../../../core/config/route-roles';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { CashBook, periodOf } from '../../models/finance.model';
import { TransactionsPageComponent } from '../transactions-page/transactions-page.component';
import { CashBookPageComponent } from './cash-book-page.component';

const API = environment.apiUrl;
const env = <T>(data: T, statusCode = 200) => ({ status: true, statusCode, message: 'ok', data });
const book = (over: Partial<CashBook> = {}): CashBook => ({
  date: '2026-12-07', openingDate: '2026-12-01', openingBalance: 1000, cashReceived: 200, cashPaid: 50, deposited: 100, withdrawn: 0, closingBalance: 1050,
  entries: [], transfers: [], otherModes: [], ...over,
});

describe('Cash book and transactions pages', () => {
  let http: HttpTestingController;

  function setup(roles: string[]) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
  }
  afterEach(() => { http.verify(); clearSessions(); });

  function openBook(data: CashBook, canEdit = true): ComponentFixture<CashBookPageComponent> {
    setup([canEdit ? 'School Admin' : 'Accountant']);
    const fixture = TestBed.createComponent(CashBookPageComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/SchoolFinance/settings`).flush(env({ openingCash: 1000, openingDate: '2026-12-01', canEdit }));
    http.expectOne((r) => r.url === `${API}/api/SchoolFinance/cashbook`).flush(env(data));
    fixture.detectChanges();
    return fixture;
  }
  const text = (f: ComponentFixture<unknown>, selector: string) => (f.nativeElement as HTMLElement).querySelector(selector)?.textContent?.trim();
  const buttons = (f: ComponentFixture<unknown>) => [...(f.nativeElement as HTMLElement).querySelectorAll('button')].map((b) => b.textContent?.trim());

  it('shows the balances; only the School Admin is offered the opening balance', () => {
    const f = openBook(book());
    expect(text(f, '[data-opening]')).toContain('1,000');
    expect(text(f, '[data-closing]')).toContain('1,050');
    expect(buttons(f)).toContain('Opening balance');
  });

  it('without an opening balance the figures are a dash, never zero', () => {
    const f = openBook(book({ openingDate: null, openingBalance: null, closingBalance: null }), false);
    expect([text(f, '[data-opening]'), text(f, '[data-closing]')]).toEqual(['—', '—']);
    expect(text(f, '.notice')).toContain('No opening balance');
    expect(buttons(f)).not.toContain('Opening balance');
  });

  it('records a bank deposit with a request id and reloads', () => {
    const f = openBook(book());
    (f.componentInstance as unknown as Record<string, any>)['transferring'].set(true);
    f.detectChanges();
    const modal = f.debugElement.query((d) => d.name === 'app-cash-transfer-modal').componentInstance as Record<string, any>;
    modal['form'].patchValue({ direction: 'CASH_TO_BANK', amount: 500 });
    modal['submit']();
    const req = http.expectOne(`${API}/api/SchoolFinance/transfers`);
    expect(req.request.body).toMatchObject({ direction: 'CASH_TO_BANK', amount: 500, reference: null });
    expect(req.request.body.requestId).toMatch(/^[0-9a-f-]{36}$/);
    req.flush(env({ voucherNumber: 'TRF-2026-0001' }, 201));
    http.expectOne((r) => r.url === `${API}/api/SchoolFinance/cashbook`).flush(env(book()));
  });

  it('the transactions list shows the totals of the whole filter and warns about later voids', () => {
    setup(['Accountant']);
    const f = TestBed.createComponent(TransactionsPageComponent);
    f.detectChanges();
    const req = http.expectOne((r) => r.url === `${API}/api/SchoolFinance/transactions`);
    expect([req.request.params.get('page'), req.request.params.has('includeVoided'), req.request.params.has('type')]).toEqual(['1', false, false]);
    req.flush(env({ from: '2026-12-01', to: '2026-12-07', items: [], totalCount: 0, page: 1, pageSize: 25, moneyIn: 1629.01, moneyOut: 820.73, net: 808.28, byType: [], voidedAfterPeriodCount: 2 }));
    f.detectChanges();
    expect(text(f, '[data-totals]')).toContain('1,629.01');
    expect(text(f, '.notice')).toContain('2 line(s)');
  });

  it('quick periods: last month and the April to March financial year', () => {
    setup(['School Admin']);
    expect(periodOf('last-month', '2027-01-15')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodOf('financial-year', '2027-02-01')).toEqual({ from: '2026-04-01', to: '2027-02-01' });
    expect(periodOf('financial-year', '2026-04-01')).toEqual({ from: '2026-04-01', to: '2026-04-01' });
  });

  it('only the School Admin and the Accountant reach the two pages', () => {
    setup(['School Admin']);
    for (const role of Object.values(ROLES)) {
      const allowed = role === ROLES.SCHOOL_ADMIN || role === ROLES.ACCOUNTANT;
      for (const url of ['/finance/transactions', '/finance/cash-book']) expect([role, url, canAccess(url, [role])]).toEqual([role, url, allowed]);
    }
  });
});
