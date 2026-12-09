import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ROLES, canAccess } from '../../../../core/config/route-roles';
import { YearContextService } from '../../../../core/services/year-context.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { visibleNav } from '../../../../layouts/main-layout/nav.config';
import { FinanceTilesComponent } from '../../components/finance-tiles/finance-tiles.component';
import { FinanceDashboard, FinanceSummary, FinanceTotals, SalaryRegister, financialYearOf, localToday } from '../../models/finance.model';
import { categoryCsv, monthlyCsv, salaryRegisterCsv } from '../../utils/finance-report-csv';
import { FinanceReportsPageComponent } from './finance-reports-page.component';

const API = environment.apiUrl;
const SUMMARY = `${API}/api/SchoolFinance/reports/summary`;
const REGISTER = `${API}/api/SchoolFinance/reports/salary-register`;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const year = (id: number, name: string, over: Record<string, unknown> = {}) => ({ academicYearId: id, schoolId: 'S', yearName: name, startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: false, statusName: 'Active', isClosed: false, ...over });

const TOTALS: FinanceTotals = { fees: 1000.1, lateFees: 50, feeTax: 18, otherIncome: 60, totalIncome: 1128.1, salaries: 1500, expenses: 120, refunds: 0, totalExpense: 1620, net: -491.9 };
const summary = (over: Partial<FinanceSummary> = {}): FinanceSummary => ({
  view: 'financial', label: 'FY 2026-27', from: '2026-04-01', to: '2027-03-31', detailed: true, hasData: true, totals: TOTALS, voidedLaterCount: 0, voidedLaterMonths: [],
  months: [{ ...TOTALS, month: '2026-04-01' }],
  categories: [{ sourceType: 'EXPENSE', direction: 'OUT', categoryName: '=Rent', amount: 120, count: 1 }],
  ...over,
});
const register = (over: Partial<SalaryRegister> = {}): SalaryRegister => ({
  view: 'financial', label: 'FY 2026-27', from: '2026-04-01', to: '2027-03-31', voidedLaterCount: 0, voidedLaterMonths: [], totalAmount: 1500,
  rows: [{ salaryPaymentId: 7, paymentDate: '2026-05-02', voucherNumber: 'SAL-2026-0001', employeeId: 'E1', employeeName: '@Asha', designationName: 'Teacher', month: 4, year: 2026, salaryAmount: 1500, amount: 1500, paymentMode: 'Cash' }],
  ...over,
});

describe('FinanceReportsPageComponent', () => {
  let fixture: ComponentFixture<FinanceReportsPageComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const settle = () => { TestBed.tick(); fixture.detectChanges(); };
  const asked = (url: string) => http.expectOne((r) => r.url === url);
  const answer = (s = summary(), r = register()) => { asked(SUMMARY).flush(env(s)); asked(REGISTER).flush(env(r)); settle(); };

  function create(role: string): void {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', roles: [role] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FinanceReportsPageComponent);
    settle();
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env([year(6, '2025-26'), year(7, '2026-27', { isCurrent: true })])));
    settle();
  }
  afterEach(() => { http.verify(); clearSessions(); });

  it('opens on the current financial year with totals, months, categories, the register and exports', () => {
    create('Accountant');
    const req = asked(SUMMARY);
    expect(req.request.params.get('view')).toBe('financial');
    expect(req.request.params.get('year')).toBe(String(financialYearOf(localToday())));
    expect(req.request.params.has('academicYearId')).toBe(false);
    req.flush(env(summary()));
    asked(REGISTER).flush(env(register()));
    settle();
    for (const s of ['Late fee', 'Tax on fees', 'owed onward', 'Net cash movement', 'April 2026', 'Salary register (by paid date)', 'SAL-2026-0001', '@Asha', '1,128.1']) expect(text()).toContain(s);
    expect(el().querySelectorAll('[data-export]')).toHaveLength(3);
    expect(el().querySelector('[data-notice]')).toBeNull();
  });

  it('a Principal gets the totals only: no register is asked for, and there is no breakdown or export', () => {
    create('Principal');
    asked(SUMMARY).flush(env(summary({ detailed: false, months: null, categories: null })));
    settle();
    http.expectNone((r) => r.url === REGISTER);
    expect(el().querySelector('[data-total="salaries"]')!.textContent).toContain('1,500');
    for (const t of ['months', 'categories', 'register']) expect(el().querySelector(`[data-table="${t}"]`)).toBeNull();
    expect(el().querySelector('[data-export]')).toBeNull();
  });

  it('shows a dash, never 0, for the figures the server withholds, and says why', () => {
    create('Principal');
    asked(SUMMARY).flush(env(summary({ detailed: false, months: null, categories: null, totals: { ...TOTALS, salaries: null, totalExpense: null, net: null } })));
    settle();
    for (const line of ['salaries', 'expense', 'net']) expect(el().querySelector(`[data-total="${line}"] .num`)!.textContent!.trim()).toBe('—');
    expect(el().querySelector('[data-total="expenses"]')!.textContent).toContain('120');
    expect(el().querySelector('[data-note="salary-hidden"]')!.textContent).toContain('fewer than 3 salary payments');
  });

  it('fee refunds are a line of their own in the totals, in every month and in the export, and a Principal sees the refunds while the dash rule still hides the salary figures', () => {
    create('School Admin');
    const withRefunds = { ...TOTALS, refunds: 250.5, totalExpense: 1870.5, net: -742.4 };
    asked(SUMMARY).flush(env(summary({ totals: withRefunds, months: [{ ...withRefunds, month: '2026-04-01' }] })));
    asked(REGISTER).flush(env(register()));
    settle();
    expect(el().querySelector('[data-total="refunds"]')!.textContent).toContain('250.5');
    expect(el().querySelector('[data-table="months"]')!.textContent).toContain('Refunds');
    expect(el().querySelector('[data-table="months"] tbody')!.textContent).toContain('250.5');
  });

  it('a Principal sees the refunds line while the dash rule still hides the salary figures', () => {
    const withRefunds = { ...TOTALS, refunds: 250.5, totalExpense: 1870.5, net: -742.4 };
    create('Principal');
    asked(SUMMARY).flush(env(summary({ detailed: false, months: null, categories: null, totals: { ...withRefunds, salaries: null, totalExpense: null, net: null } })));
    settle();
    expect(el().querySelector('[data-total="refunds"]')!.textContent).toContain('250.5');
    for (const line of ['salaries', 'expense', 'net']) expect(el().querySelector(`[data-total="${line}"] .num`)!.textContent!.trim()).toBe('—');
  });

  it('the academic view asks for the year chosen in the top bar, follows it, and shows an empty year as empty', () => {
    create('School Admin');
    answer();
    el().querySelector<HTMLButtonElement>('[data-view="academic"] button')!.click();
    settle();
    const first = asked(SUMMARY);
    expect(first.request.params.get('academicYearId')).toBe('7');
    expect(first.request.params.has('year')).toBe(false);
    first.flush(env(summary({ view: 'academic', label: '2026-27' })));
    asked(REGISTER).flush(env(register()));

    TestBed.inject(YearContextService).select('6');
    settle();
    const second = asked(SUMMARY);
    expect(second.request.params.get('academicYearId')).toBe('6');
    second.flush(env(summary({ view: 'academic', label: '2025-26', hasData: false, months: [], categories: [] })));
    asked(REGISTER).flush(env(register({ rows: [], totalAmount: 0 })));
    settle();
    expect(el().querySelector('[data-empty="report"]')!.textContent).toContain('No money was recorded in 2025-26');
    expect(el().querySelector('[data-table="totals"]')).toBeNull();
    expect(el().querySelector('[data-empty="register"]')).not.toBeNull();
    expect(el().querySelector('[data-export]')).toBeNull();
  });

  it('says when entries of earlier months were voided', () => {
    create('Accountant');
    answer(summary({ voidedLaterCount: 2, voidedLaterMonths: ['2026-05-01', '2026-06-01'] }));
    expect(el().querySelector('[data-notice="voided"]')!.textContent).toContain('2 entry(ies) dated in May 2026, June 2026');
  });

  it('a failed report offers Retry and shows no figures', () => {
    create('Accountant');
    asked(SUMMARY).flush({ status: false, statusCode: 500, message: 'x', data: null }, { status: 500, statusText: 'err' });
    asked(REGISTER).flush(env(register()));
    settle();
    expect(text()).toContain('Could not load the report');
    expect(el().querySelector('[data-table="totals"]')).toBeNull();
  });
});

describe('finance report exports and access', () => {
  it('the exports carry money as plain numbers (a negative one too) and defuse typed text', () => {
    const months = monthlyCsv(summary()).split('\r\n');
    expect(months[0]).toContain('"Net cash movement"');
    expect(months[0]).toContain('"Fee refunds"');
    expect(months[1]).toBe('"April 2026",1000.10,50.00,18.00,60.00,1128.10,1500.00,120.00,0.00,1620.00,-491.90');
    expect(months[2].startsWith('"Total FY 2026-27",1000.10')).toBe(true);
    expect(categoryCsv(summary().categories!).split('\r\n')[1]).toBe('"Money out","Expense","\'=Rent","1",120.00');
    const salaries = salaryRegisterCsv(register()).split('\r\n');
    expect(salaries[1]).toContain('"\'@Asha"');
    expect(salaries[1]).toContain('1500.00,1500.00');
    expect(salaries[2]).toContain('1500.00');
  });

  it('the route and menu are for School Admin, Accountant and Principal only', () => {
    for (const role of [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL]) expect(canAccess('/finance/reports', [role])).toBe(true);
    for (const role of [ROLES.TEACHER, ROLES.STUDENT, ROLES.GUARDIAN, ROLES.SUPER_ADMIN, ROLES.ADMISSION_STAFF]) expect(canAccess('/finance/reports', [role])).toBe(false);
    const menu = JSON.stringify(visibleNav([ROLES.PRINCIPAL]));
    expect(menu).toContain('/finance/reports');
    expect(menu).not.toContain('/finance/payroll');
  });
});

describe('FinanceTilesComponent', () => {
  const dashboard = (over: Partial<FinanceDashboard> = {}): FinanceDashboard => ({
    today: '2026-12-08', todayIn: 515, todayOut: 120, monthIn: 900, monthOut: 400, monthNet: 500, cashInHand: 1395, unpaidSalaryCount: 3, unpaidSalaryAmount: 60000, salaryNotSetCount: 2, partsUnavailable: [], ...over,
  });
  let http: HttpTestingController;

  function open(d: FinanceDashboard): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(FinanceTilesComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/SchoolFinance/dashboard`).flush(env(d));
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const tile = (root: HTMLElement, id: string) => root.querySelector(`[data-tile="${id}"]`)!.textContent!;
  afterEach(() => http.verify());

  it('shows the six figures', () => {
    const root = open(dashboard());
    expect(tile(root, 'today-in')).toContain('515');
    expect(tile(root, 'cash')).toContain('1,395');
    expect(tile(root, 'month-net')).toContain('500');
    expect(tile(root, 'unpaid')).toContain('60,000');
    expect(tile(root, 'not-set')).toContain('2');
  });

  it('no opening balance reads Not set; a failed part reads Unavailable, never 0', () => {
    const root = open(dashboard({ cashInHand: null, unpaidSalaryCount: null, unpaidSalaryAmount: null, salaryNotSetCount: null, partsUnavailable: ['salaries'] }));
    expect(tile(root, 'cash')).toContain('Not set');
    expect(tile(root, 'unpaid')).toContain('Unavailable');
    expect(tile(root, 'unpaid')).not.toContain('₹0');
    expect(tile(root, 'today-in')).toContain('515');
  });
});
