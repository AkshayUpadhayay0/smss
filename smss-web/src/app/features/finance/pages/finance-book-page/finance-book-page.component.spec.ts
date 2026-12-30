import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ROLES, canAccess } from '../../../../core/config/route-roles';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { FinanceEntry, FinanceKind } from '../../models/finance.model';
import { FinanceBookPageComponent } from './finance-book-page.component';

const API = environment.apiUrl;
const env = <T>(data: T, statusCode = 200) => ({ status: true, statusCode, message: 'ok', data });
const entry = (over: Partial<FinanceEntry> = {}): FinanceEntry => ({
  entryId: 7, voucherNumber: 'EXP-2026-0001', date: '2026-12-01', categoryId: 3, categoryName: 'Water', amount: 500, description: 'Tanker',
  paymentMode: 'Cash', status: 'Active', canVoid: true, attachments: [], ...over,
});
const page = (items: FinanceEntry[]) => ({ items, totalCount: items.length, page: 1, pageSize: 25, activeTotal: 500 });
const CATEGORIES = [{ categoryId: 3, kind: 'EXPENSE', categoryName: 'Water', isActive: true }, { categoryId: 4, kind: 'EXPENSE', categoryName: 'Old', isActive: false }];

describe('FinanceBookPageComponent', () => {
  let fixture: ComponentFixture<FinanceBookPageComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const row = (voucher: string) => el().querySelector(`tr[data-voucher="${voucher}"]`)!;
  const button = (root: Element, label: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  const list = (path = 'expenses') => http.expectOne((r) => r.method === 'GET' && r.url === `${API}/api/SchoolFinance/${path}`);
  const child = (name: string) => fixture.debugElement.query((d) => d.name === name).componentInstance as Record<string, any>;

  const VEHICLES = [{ vehicleId: 5, vehicleLabel: 'Bus 1', registrationNumber: 'UP32', isActive: true }];

  function open(items: FinanceEntry[], kind: FinanceKind = 'EXPENSE') {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['Accountant'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FinanceBookPageComponent);
    fixture.componentRef.setInput('kind', kind);
    fixture.detectChanges();
    http.expectOne(`${API}/api/SchoolFinance/categories?kind=${kind}`).flush(env(CATEGORIES));
    if (kind === 'EXPENSE') http.expectOne(`${API}/api/SchoolFinance/vehicles`).flush(env(VEHICLES));
    list(kind === 'EXPENSE' ? 'expenses' : 'incomes').flush(env(page(items)));
    fixture.detectChanges();
  }
  afterEach(() => { http.verify(); clearSessions(); });

  it('offers Void only where the server allows it, and nothing to change on a voided entry', () => {
    open([entry(), entry({ entryId: 8, voucherNumber: 'EXP-2026-0002', canVoid: false }), entry({ entryId: 9, voucherNumber: 'EXP-2026-0003', status: 'Voided', canVoid: false, voidReason: 'Twice' })]);
    expect(button(row('EXP-2026-0001'), 'Void')).toBeDefined();
    expect(button(row('EXP-2026-0002'), 'Void')).toBeUndefined();
    expect(button(row('EXP-2026-0002'), 'Edit')).toBeDefined();
    expect(row('EXP-2026-0003').textContent).toContain('Twice');
    expect(button(row('EXP-2026-0003'), 'Edit')).toBeUndefined();
  });

  it('adds an entry with a request id, offering active categories only', () => {
    open([]);
    button(el(), 'Add expense')!.click();
    fixture.detectChanges();
    const modal = child('app-finance-entry-modal');
    expect(modal['categoryOptions']().map((o: { label: string }) => o.label)).toEqual(['Water']);
    modal['form'].patchValue({ categoryId: '3', amount: 120.5, paymentMode: 'UPI', description: '  Tanker  ' });
    modal['submit']();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === `${API}/api/SchoolFinance/expenses`);
    expect(req.request.body).toMatchObject({ categoryId: 3, amount: 120.5, paymentMode: 'UPI', description: 'Tanker', party: null });
    expect(req.request.body.requestId).toMatch(/^[0-9a-f-]{36}$/);
    req.flush(env(entry(), 201));
    list().flush(env(page([entry()])));
  });

  it('editing sends only the description, the reference and the vehicle', () => {
    open([entry()]);
    button(row('EXP-2026-0001'), 'Edit')!.click();
    fixture.detectChanges();
    const modal = child('app-finance-entry-modal');
    modal['form'].patchValue({ description: 'Water tanker', reference: 'B-9' });
    modal['submit']();
    const req = http.expectOne(`${API}/api/SchoolFinance/expenses/7`);
    expect([req.request.method, req.request.body]).toEqual(['PUT', { description: 'Water tanker', reference: 'B-9', vehicleId: null }]);
    req.flush(env(entry()));
    list().flush(env(page([entry()])));
  });

  it('shows the bus of an expense, keeps it on edit and can move it', () => {
    open([entry({ vehicleId: 5, vehicleName: 'Bus 1 (UP32)' })]);
    expect(row('EXP-2026-0001').textContent).toContain('Vehicle: Bus 1 (UP32)');
    button(row('EXP-2026-0001'), 'Edit')!.click();
    fixture.detectChanges();
    const modal = child('app-finance-entry-modal');
    expect(modal['form'].controls.vehicleId.value).toBe('5');
    expect(modal['vehicleOptions']().map((o: { label: string }) => o.label)).toEqual(['Not for a vehicle', 'Bus 1 (UP32)']);
    modal['submit']();
    const req = http.expectOne(`${API}/api/SchoolFinance/expenses/7`);
    expect(req.request.body.vehicleId).toBe(5);
    req.flush(env(entry()));
    list().flush(env(page([entry()])));
  });

  it('marks a transport category', () => {
    open([]);
    button(el(), 'Categories')!.click();
    fixture.detectChanges();
    button(el().querySelector('li[data-category="3"]')!, 'Mark transport')!.click();
    http.expectOne((r) => r.method === 'POST' && r.url === `${API}/api/SchoolFinance/categories/3/toggle-transport`).flush(env({ ...CATEGORIES[0], isTransport: true }));
    http.expectOne(`${API}/api/SchoolFinance/categories?kind=EXPENSE`).flush(env(CATEGORIES));
    list().flush(env(page([])));
  });

  it('voiding sends the reason and reloads', () => {
    open([entry()]);
    (fixture.componentInstance as unknown as Record<string, any>)['voiding'].set(entry());
    (fixture.componentInstance as unknown as Record<string, any>)['confirmVoid']('Entered twice');
    const req = http.expectOne(`${API}/api/SchoolFinance/expenses/7/void`);
    expect(req.request.body).toEqual({ reason: 'Entered twice' });
    req.flush(env(entry({ status: 'Voided' })));
    list().flush(env(page([])));
  });

  it('other income uses its own endpoint and has no bill upload', () => {
    open([entry({ voucherNumber: 'INC-2026-0001' })], 'INCOME');
    expect(button(el(), 'Add income')).toBeDefined();
    expect(button(row('INC-2026-0001'), 'Attach bill')).toBeUndefined();
  });

  it('only the School Admin and the Accountant reach the two pages', () => {
    open([]);
    for (const role of Object.values(ROLES)) {
      const allowed = role === ROLES.SCHOOL_ADMIN || role === ROLES.ACCOUNTANT;
      for (const url of ['/finance/expenses', '/finance/income']) expect([role, url, canAccess(url, [role])]).toEqual([role, url, allowed]);
    }
  });
});
