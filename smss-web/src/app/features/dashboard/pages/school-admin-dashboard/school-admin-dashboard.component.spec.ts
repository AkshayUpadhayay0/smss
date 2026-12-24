import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ApexOptions } from 'ng-apexcharts';
import { environment } from '../../../../../environments/environment';
import { YearContextService } from '../../../../core/services/year-context.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { ChartHostComponent } from '../../components/chart/chart.component';
import { AttendanceTrendWidgetComponent } from '../../components/attendance-trend-widget/attendance-trend-widget.component';
import { AlertsWidgetComponent } from '../../components/alerts-widget/alerts-widget.component';
import { FeeTrendWidgetComponent } from '../../components/fee-trend-widget/fee-trend-widget.component';
import { WhatsAppMonthCardComponent } from '../../../whatsapp-usage/components/whatsapp-month-card.component';
import { AdmissionsWidgetComponent } from '../../components/admissions-widget/admissions-widget.component';
import { EventsWidgetComponent } from '../../components/events-widget/events-widget.component';
import { NoticesWidgetComponent } from '../../components/notices-widget/notices-widget.component';
import { SchoolAdminDashboard } from '../../models/school-admin-dashboard.model';
import { dashboard } from '../../utils/school-admin-dashboard.testing';
import { SchoolAdminDashboardComponent } from './school-admin-dashboard.component';

const URL = `${environment.apiUrl}/api/Dashboard/school-admin`;
const YEARS = `${environment.apiUrl}/api/AcademicYear`;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });

/** ApexCharts needs a real browser, so the specs swap the one component that draws them. */
@Component({ selector: 'app-chart', changeDetection: ChangeDetectionStrategy.OnPush, template: '<span class="chart-stub"></span>' })
class StubChartComponent {
  readonly options = input.required<ApexOptions>();
  readonly label = input('Chart');
}

/** The three list cards load their own data (they have their own specs): here they are markers only. */
@Component({ selector: 'app-events-widget', template: '<i data-widget="events"></i>', changeDetection: ChangeDetectionStrategy.OnPush })
class StubEventsWidgetComponent {}
@Component({ selector: 'app-notices-widget', template: '<i data-widget="notices"></i>', changeDetection: ChangeDetectionStrategy.OnPush })
class StubNoticesWidgetComponent {}
@Component({ selector: 'app-admissions-widget', template: '<i data-widget="admissions"></i>', changeDetection: ChangeDetectionStrategy.OnPush })
class StubAdmissionsWidgetComponent {}

/** The WhatsApp card loads its own data (it has its own spec): a marker only. */
@Component({ selector: 'app-whatsapp-month-card', template: '<i></i>', changeDetection: ChangeDetectionStrategy.OnPush })
class StubWhatsAppCardComponent {}

/** The two trend widgets load their own data (they have their own specs): here they are markers only. */
@Component({ selector: 'app-attendance-trend-widget', template: '<i data-widget="attendance"></i>', changeDetection: ChangeDetectionStrategy.OnPush })
class StubAttendanceWidgetComponent { readonly yearId = input<number | undefined>(); }
@Component({ selector: 'app-alerts-widget', template: '<i data-widget="alerts"></i>', changeDetection: ChangeDetectionStrategy.OnPush })
class StubAlertsWidgetComponent { readonly yearId = input<number | undefined>(); }
@Component({ selector: 'app-fee-trend-widget', template: '<i data-widget="fees"></i>', changeDetection: ChangeDetectionStrategy.OnPush })
class StubFeeWidgetComponent { readonly yearId = input<number | undefined>(); }

describe('SchoolAdminDashboardComponent', () => {
  let fixture: ComponentFixture<SchoolAdminDashboardComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const card = (id: string) => el().querySelector(`[data-card="${id}"]`) as HTMLElement | null;

  const year = (id: number, name: string, over: Record<string, unknown> = {}) => ({
    academicYearId: id, schoolId: 'S', yearName: name, startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: false, statusName: 'Active', isClosed: false, ...over,
  });
  /** The page also lists the school's years for its selector. */
  function flushYears(years: unknown[] = [year(3, '2026-27', { isCurrent: true })]): void {
    http.match(YEARS).forEach((r) => r.flush(env(years)));
  }

  function open(flush?: (req: TestRequest) => void, years?: unknown[]): void {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'School Id', roles: ['School Admin'], schoolName: 'ZZ Demo School' }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    TestBed.overrideComponent(SchoolAdminDashboardComponent, { remove: { imports: [ChartHostComponent, AttendanceTrendWidgetComponent, FeeTrendWidgetComponent, AlertsWidgetComponent, EventsWidgetComponent, NoticesWidgetComponent, AdmissionsWidgetComponent, WhatsAppMonthCardComponent] }, add: { imports: [StubChartComponent, StubAttendanceWidgetComponent, StubFeeWidgetComponent, StubAlertsWidgetComponent, StubEventsWidgetComponent, StubNoticesWidgetComponent, StubAdmissionsWidgetComponent, StubWhatsAppCardComponent] } });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SchoolAdminDashboardComponent);
    fixture.detectChanges();
    flushYears(years);
    TestBed.tick();   // the page follows the header's viewing year
    fixture.detectChanges();
    if (flush) {
      flush(http.expectOne((r) => r.url === URL));
      fixture.detectChanges();
    }
  }
  const withData = (d: SchoolAdminDashboard) => (req: TestRequest) => req.flush(env(d));

  afterEach(() => {
    http.verify();
    clearSessions();
  });

  it('no longer carries the standalone Pending promotion tile (it is an alert now)', () => {
    open(withData(dashboard()));
    expect(el().querySelector('app-pending-promotion-tile')).toBeNull();
    expect(el().querySelector('app-alerts-widget')).not.toBeNull();
  });

  it('shows the three list cards under the alerts, in the order events, notices, admissions', () => {
    open(withData(dashboard()));
    const order = Array.from(el().querySelectorAll('[data-widget]'), (n) => n.getAttribute('data-widget'));
    expect(order).toEqual(['attendance', 'fees', 'alerts', 'events', 'notices', 'admissions']);
  });

  it('asks the one endpoint, with no school id anywhere in the request', () => {
    open();
    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.url).toBe(URL);   // no id in the path
    expect(req.request.params.keys()).toEqual(['academicYearId']);   // only the (explicit) year; never a school id
    req.flush(env(dashboard()));
  });

  it('shows loading skeletons while the request is open, then the key figures and only a Finance heading', () => {
    open();
    expect(el().querySelector('[data-state="loading"]')).not.toBeNull();
    expect(el().querySelectorAll('.sk-card').length).toBe(6);
    http.expectOne((r) => r.url === URL).flush(env(dashboard()));
    fixture.detectChanges();
    expect(el().querySelector('[data-state="loading"]')).toBeNull();
    expect([...el().querySelectorAll('h2')].map((h) => h.textContent?.replace(/\s+/g, ' ').trim())).toEqual(['Finance Academic Year 2026-27']);
  });

  it('shows the six key figures, in order, each with its figure', () => {
    open(withData(dashboard()));
    expect([...el().querySelectorAll('[aria-label="Key figures"] [data-card]')].map((c) => c.getAttribute('data-card'))).toEqual(['total-students', 'employees', 'attendance', 'collected', 'outstanding', 'pending-admissions']);
    expect(card('total-students')!.textContent).toContain('6');
    expect(card('employees')!.textContent).toContain('6');
    expect(card('employees')!.textContent).toContain('Teachers 2');   // the groups are a detail line
    expect(card('attendance')!.textContent).toContain('66.7%');
    expect(card('attendance')!.textContent).toContain('2 of 3 marked present');
    expect(card('collected')!.textContent).toContain('₹2,500');
    expect(card('outstanding')!.textContent).toContain('₹1,26,681');
    expect(card('pending-admissions')!.textContent).toContain('4');
  });

  it('every key figure opens its own report or list, and the tooltip carries the exact paise', () => {
    open(withData(dashboard()));
    const href = (id: string) => (card(id) as HTMLAnchorElement).getAttribute('href');
    expect(['total-students', 'employees', 'attendance', 'collected', 'outstanding', 'pending-admissions'].map(href))
      .toEqual(['/students', '/employees', '/attendance/report', '/fee-dashboard', '/fee-dashboard', '/admissions']);
    expect(card('outstanding')!.getAttribute('title')).toContain('Exact: ₹1,26,680.50.');
    expect(card('collected')!.getAttribute('title')).toContain('not voided');
  });

  it('has no paid / not-paid donut any more', () => {
    open(withData(dashboard()));
    expect(card('paid')).toBeNull();
    expect(card('not-paid')).toBeNull();
    expect(text()).not.toContain('Paid vs not paid');
  });

  it('keeps the smaller figures: new admissions and vehicles. Pending documents and parent details are alerts now, not cards', () => {
    open(withData(dashboard()));
    expect(card('new-admissions')!.textContent).toContain('3');
    expect(card('vehicles')!.textContent).toContain('2');
    expect(card('pending-documents')).toBeNull();
    expect(card('parent-details')).toBeNull();
  });

  it('puts the money cards in a Finance section, with the net card saying what it includes', () => {
    open(withData(dashboard()));
    const finance = el().querySelector('[aria-labelledby="sec-finance"]') as HTMLElement;
    expect(finance).not.toBeNull();
    expect(card('expenses-month')!.querySelector('[data-sub]')!.textContent).toContain('Of which salaries: ₹12,000');
    expect(card('expenses-month')!.textContent).toContain('₹12,451');
    expect(card('expenses-month')!.getAttribute('title')).toContain('Exact: ₹12,450.75.');
    expect(card('expenses-session')!.textContent).toContain('₹15,000');
    expect(card('income-session')!.textContent).toContain('₹2,700');
    expect(card('income-session')!.textContent).toContain('Academic Year 2026-27');
    expect(card('net-month')!.textContent).toContain('-₹9,801');
    expect(card('net-month')!.querySelector('[data-explain]')!.textContent).toMatch(/all years.*late fees.*other income/);
    expect(finance.textContent).not.toMatch(/not set up|not recorded/i);
    expect(finance.querySelector('app-chart')).not.toBeNull();
    expect(el().querySelector('[data-note="expenses"]')).toBeNull();
    expect(card('income-month')).toBeNull();   // it is the Fee Collected card above
  });

  it('shows no Finance section at all while Finance is locked, and the fee figures stay in the key row', () => {
    open(withData(dashboard({ financeLocked: true, expensesSetUp: false, expensesThisMonth: null, expensesThisSession: null, money: null })));
    expect(el().querySelector('[aria-labelledby="sec-finance"]')).toBeNull();
    expect(el().querySelector('app-chart')).toBeNull();
    expect(card('collected')).not.toBeNull();
  });

  it('says "No expenses recorded" for a year with none', () => {
    open(withData(dashboard({ expensesThisMonth: 0, expensesThisSession: 0, money: { salaryThisMonth: 0, salaryThisSession: 0, moneyInThisMonth: 0, netThisMonth: 0 } })));
    for (const id of ['expenses-month', 'expenses-session']) expect(card(id)!.textContent).toContain('No expenses recorded');
  });

  it('hides the vehicles card when the school has no vehicles', () => {
    open(withData(dashboard({ activeVehicles: 0 })));
    expect(card('vehicles')).toBeNull();
  });

  it("Today's Attendance says \"Not marked yet\" when nothing was marked, never 0%", () => {
    open(withData(dashboard({ attendanceMarkedToday: 0, attendancePresentToday: 0 })));
    expect(card('attendance')!.textContent).toContain('Not marked yet');
    expect(card('attendance')!.textContent).not.toMatch(/0\s*%/);
  });

  it('a school with no current academic year shows "Not set up yet" for the session figures, not zeros', () => {
    open(withData(dashboard({ session: null, incomeThisSession: null, expensesThisSession: null, newAdmissionsThisSession: null })));
    expect(card('income-session')!.textContent).toContain('Not set up yet');
    expect(card('new-admissions')!.textContent).toContain('Not set up yet');
  });

  it('a brand-new school (no students, no staff) gets an empty-state note', () => {
    open(withData(dashboard({ totalStudents: 0, employees: { total: 0, teachers: 0, accountants: 0, admissionStaff: 0, drivers: 0, other: 0 }, activeVehicles: 0 })));
    expect(el().querySelector('[data-state="empty"]')).not.toBeNull();
    expect(text()).toContain('No students or staff have been added yet');
  });

  it('shows an error with a Try again button that asks again', () => {
    open();
    http.expectOne((r) => r.url === URL).flush({ message: 'x' }, { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(el().querySelector('[data-state="error"]')).not.toBeNull();
    expect(text()).toContain('could not be loaded');
    (el().querySelector('[data-state="error"] button') as HTMLButtonElement).click();
    http.expectOne((r) => r.url === URL).flush(env(dashboard()));
    fixture.detectChanges();
    expect(el().querySelector('[data-state="error"]')).toBeNull();
    expect(card('total-students')).not.toBeNull();
  });

  it('the welcome banner names the school and the academic year', () => {
    open(withData(dashboard()));
    expect(text()).toContain('Welcome Back, School Admin');
    expect(text()).toContain('ZZ Demo School');
    expect(text()).toContain('Academic Year 2026-27');
  });
  it('has no year picker of its own (the year is chosen once, in the header) and asks for the viewing year explicitly', () => {
    open();
    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.params.get('academicYearId')).toBe('3');            // the current year, sent as an explicit id
    req.flush(env(dashboard()));
    fixture.detectChanges();
    expect(el().querySelector('app-select')).toBeNull();
  });

  it('picking another year in the header asks the endpoint for that year only and never changes the current year', () => {
    open(withData(dashboard()), [year(2, '2027-28'), year(3, '2026-27', { isCurrent: true })]);
    TestBed.inject(YearContextService).select('2');
    TestBed.tick();
    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.params.get('academicYearId')).toBe('2');
    expect(req.request.method).toBe('GET');
    req.flush(env(dashboard({ session: { academicYearId: 2, name: '2027-28', startDate: '2027-04-01', endDate: '2028-03-31', isCurrent: false, isClosed: false } })));
    fixture.detectChanges();
    expect(el().querySelector('[data-note="viewing"]')!.textContent).toContain('You are viewing 2027-28');
    expect(el().querySelector('[data-note="viewing"]')!.textContent).toContain('current year is 2026-27');
  });

  it('says so, in words, when "this month" was moved into the viewed year', () => {
    open(withData(dashboard({ monthClamped: true, monthNote: 'Showing March 2027: today is after the academic year 2026-27.' })));
    expect(el().querySelector('[data-note="month"]')!.textContent).toContain('Showing March 2027');
  });

  it('asks for the school WhatsApp number with a banner when it is missing, and shows nothing when it is set', () => {
    open(withData(dashboard({ whatsAppMissing: true })));
    expect(el().querySelector('[data-banner="whatsapp-missing"]')!.textContent).toContain('no WhatsApp number');
    expect(el().querySelector('[data-note="viewing"]')).toBeNull();
    expect(card('total-students')).not.toBeNull();   // the rest of the dashboard still works
  });

  it('no WhatsApp banner when the number is set', () => {
    open(withData(dashboard({ whatsAppMissing: false })));
    expect(el().querySelector('[data-banner="whatsapp-missing"]')).toBeNull();
  });

  it('a year with no fee items shows "No fee structure yet" on the fee cards, not zeros', () => {
    open(withData(dashboard({ hasFeeSetup: false, totalStudents: 0, feeCollectedThisMonth: 0, feeOutstandingThisMonth: 0, feeOutstandingYear: 0, incomeThisMonth: 0, incomeThisSession: 0 })));
    for (const id of ['collected', 'outstanding', 'late-fee', 'income-session']) expect(card(id)!.textContent).toContain('No fee structure yet');
    expect(card('total-students')!.textContent).toContain('0');
  });

  it('Fee Collected cannot be read as total cash received: it names the year and says what it leaves out', () => {
    open(withData(dashboard()));
    expect(card('collected')!.textContent).toContain('2026-27 fees');
    expect(card('collected')!.getAttribute('title')).toContain('not the total cash received');
  });

  it('a failed year-wide outstanding says Unavailable, and the rest of the page is untouched', () => {
    open(withData(dashboard({ feeOutstandingYear: null, pendingAdmissions: null })));
    expect(card('outstanding')!.textContent).toContain('Unavailable');
    expect(card('pending-admissions')!.textContent).toContain('Unavailable');
    expect(card('collected')!.textContent).toContain('₹2,500');
    expect(card('total-students')!.textContent).toContain('6');
  });

  it('uses the compact welcome banner', () => {
    open(withData(dashboard()));
    expect(el().querySelector('.welcome.compact')).not.toBeNull();
  });
});
