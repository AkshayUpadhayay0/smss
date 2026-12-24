import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { AlertItem, SchoolAdminAlerts } from '../../models/school-admin-alerts.model';
import { alertRows, alertText } from '../../utils/school-admin-alerts-format';
import { AlertsWidgetComponent } from './alerts-widget.component';

const URL = `${environment.apiUrl}/api/Dashboard/school-admin/alerts`;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const item = (code: AlertItem['code'], severity: AlertItem['severity'], count: number | null = 0, amount: number | null = null): AlertItem => ({ code, severity, count, amount });
const alerts = (items: AlertItem[]): SchoolAdminAlerts => ({ today: '2026-12-23', session: null, items });

describe('alert sentences and rows', () => {
  it('say what waits, what is clear and what could not be checked', () => {
    expect(alertText(item('EMPLOYEE_LEAVE_PENDING', 'ATTENTION', 1))).toBe('1 staff leave request waiting');
    expect(alertText(item('EMPLOYEE_LEAVE_PENDING', 'ATTENTION', 12))).toBe('12 staff leave requests waiting');
    expect(alertText(item('STUDENT_LEAVE_PENDING', 'OK'))).toBe('No student leave requests waiting');
    expect(alertText(item('SECTIONS_WITHOUT_CLASS_TEACHER', 'ATTENTION', 3))).toBe('3 sections have no class teacher');
    expect(alertText(item('FEES_OVERDUE', 'ATTENTION', 1200, 4850050.5))).toBe('1,200 students have overdue fees (₹48,50,051)');
    expect(alertText(item('ATTENDANCE_NOT_MARKED_TODAY', 'ATTENTION', 1))).toBe('Attendance not marked today in 1 section');
    expect(alertText(item('PROMOTION_PENDING', 'OK'))).toBe('No student is waiting for promotion');
    expect(alertText(item('PARENT_DETAILS_INCOMPLETE', 'ATTENTION', 2))).toBe('2 parents need WhatsApp or email details');
    expect(alertText(item('PENDING_DOCUMENTS', 'UNAVAILABLE', null))).toBe('Pending documents could not be checked');
  });

  it('put what needs doing first, then what could not be checked, then the ticks, and link only readable ones', () => {
    const rows = alertRows([item('EMPLOYEE_LEAVE_PENDING', 'OK'), item('FEES_OVERDUE', 'ATTENTION', 2, 10), item('PENDING_DOCUMENTS', 'UNAVAILABLE', null), item('PROMOTION_PENDING', 'ATTENTION', 5)]);
    expect(rows.map((r) => r.code)).toEqual(['FEES_OVERDUE', 'PROMOTION_PENDING', 'PENDING_DOCUMENTS', 'EMPLOYEE_LEAVE_PENDING']);
    expect(rows.map((r) => r.link)).toEqual(['/fee-dashboard', '/promotion/pending', undefined, '/leave/requests']);
  });
});

describe('AlertsWidgetComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AlertsWidgetComponent>;
  const html = () => fixture.nativeElement as HTMLElement;

  function setup(): void {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'School Id', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AlertsWidgetComponent);
    fixture.componentRef.setInput('yearId', 3);
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  }
  const answer = (body: object, status = 200) => {
    http.expectOne((q) => q.url === URL).flush(body, { status, statusText: 'x' });
    fixture.detectChanges();
  };
  afterEach(() => { http.verify(); clearSessions(); });

  it('shows a skeleton first, asks for the viewed year, then amber and green rows with links', () => {
    setup();
    expect(html().querySelector('[data-state=loading]')).not.toBeNull();
    const r = http.expectOne((q) => q.url === URL);
    expect(r.request.params.get('academicYearId')).toBe('3');
    r.flush(env(alerts([item('STUDENT_LEAVE_PENDING', 'OK'), item('FEES_OVERDUE', 'ATTENTION', 4, 9000)])));
    fixture.detectChanges();
    const rows = Array.from(html().querySelectorAll('[data-alert]'));
    expect(rows.map((x) => x.getAttribute('data-tone'))).toEqual(['attention', 'ok']);
    expect(rows[0].textContent).toContain('4 students have overdue fees (₹9,000)');
    expect(rows[0].querySelector('a')!.getAttribute('href')).toBe('/fee-dashboard');
    expect(rows[1].textContent).toContain('No student leave requests waiting');
    expect(html().querySelector('[data-badge=attention]')!.textContent).toContain('1 needs attention');
  });

  it('says All clear when every row is OK', () => {
    setup();
    answer(env(alerts([item('EMPLOYEE_LEAVE_PENDING', 'OK'), item('PENDING_DOCUMENTS', 'OK')])));
    expect(html().querySelector('[data-badge=clear]')).not.toBeNull();
    expect(html().querySelectorAll('[data-tone=ok]').length).toBe(2);
  });

  it('shows an empty state when the server lists nothing (everything locked or not applicable)', () => {
    setup();
    answer(env(alerts([])));
    expect(html().querySelector('[data-state=empty]')!.textContent).toContain('All clear');
  });

  it('shows an unreadable item grey with no link and never as OK or 0', () => {
    setup();
    answer(env(alerts([item('PENDING_DOCUMENTS', 'UNAVAILABLE', null)])));
    const row = html().querySelector('[data-alert=PENDING_DOCUMENTS]')!;
    expect(row.getAttribute('data-tone')).toBe('unavailable');
    expect(row.querySelector('a')).toBeNull();
    expect(row.textContent).toContain('could not be checked');
    expect(row.textContent).not.toMatch(/\b0\b/);
  });

  it('shows an error with Try again, and retry asks again', () => {
    setup();
    answer({}, 500);
    expect(html().querySelector('[data-state=error]')).not.toBeNull();
    (html().querySelector('[data-state=error] button') as HTMLButtonElement).click();
    answer(env(alerts([item('EMPLOYEE_LEAVE_PENDING', 'OK')])));
    expect(html().querySelector('[data-alert]')).not.toBeNull();
  });

  it('hides itself when answered FEATURE_LOCKED', () => {
    setup();
    answer({ code: 'FEATURE_LOCKED' }, 403);
    expect(html().querySelector('app-dash-panel')).toBeNull();
  });
});
