import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../core/testing/auth-test-utils';
import { admissionRows, dayLabel, eventRows, noticeRows } from '../utils/school-admin-lists-format';
import { AdmissionsWidgetComponent } from './admissions-widget/admissions-widget.component';
import { EventsWidgetComponent } from './events-widget/events-widget.component';
import { NoticesWidgetComponent } from './notices-widget/notices-widget.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });

const EVENT = { eventId: 1, academicYearId: 3, eventTitle: 'Annual Day', startDate: '2026-12-26', endDate: '2026-12-27', isAllDay: true, startTime: null, endTime: null, eventCategoryId: 4, categoryName: 'School Event', categoryCode: 'SCHOOL_EVENT', colorHex: '#8b5cf6', isOngoing: false };
const TIMED = { ...EVENT, eventId: 2, eventTitle: 'PTM', startDate: '2026-12-28', endDate: '2026-12-28', isAllDay: false, startTime: '09:30:00', endTime: '11:00:00', colorHex: '#f59e0b', isOngoing: true };
const NOTICE = { noticeId: 9, title: 'Winter break', body: 'Long text that must not be needed', audience: 'ALL', createdBy: 1, createdByName: 'Admin', publishedAt: '2026-12-20T05:00:00Z', updatedAt: '2026-12-20T05:00:00Z', isRead: true, statusName: 'Active' };
const ADMISSION = (id: number, status: string) => ({ admissionId: id, applicationNumber: `APP-${id}`, applicantName: `Kid ${id}`, appliedClass: 'Class 5', applicationDate: '2026-12-20', status });

describe('list formatters', () => {
  it('events: colour, title and "All day" or the time', () => {
    const rows = eventRows([EVENT, TIMED] as never);
    expect(rows[0]).toMatchObject({ title: 'Annual Day', color: '#8b5cf6', ongoing: false });
    expect(rows[0].when).toContain('All day');
    expect(rows[1].when).toContain('9:30 AM');
    expect(rows[1].ongoing).toBe(true);
    expect(eventRows([{ ...EVENT, colorHex: 'javascript:x' }] as never)[0].color).toBe('var(--color-text-muted)');   // never an unchecked colour into a style
  });
  it('notices: title, audience label and date, nothing of the body', () => {
    const [r] = noticeRows([NOTICE] as never);
    expect(r.title).toBe('Winter break');
    expect(r.audience).toBe('Everyone');
    expect(JSON.stringify(r)).not.toContain('Long text');
  });
  it('admissions: the real status label and colour for every status, an unknown code shown as it is', () => {
    const rows = admissionRows(['APPLICATION_SUBMITTED', 'ADMITTED', 'REJECTED', 'CANCELLED', 'SOMETHING_NEW'].map((s, i) => ADMISSION(i + 1, s)));
    expect(rows.map((r) => r.statusLabel)).toEqual(['Application added', 'Confirmed', 'Rejected', 'Cancelled', 'SOMETHING_NEW']);
    expect(rows.map((r) => r.tone)).toEqual(['blue', 'violet', 'red', 'gray-strike', 'gray']);
    expect(rows[0].date).toBe(dayLabel('2026-12-20'));
  });
});

describe('list widgets', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<unknown>;
  const html = () => fixture.nativeElement as HTMLElement;

  function setup<T>(cmp: Type<T>): void {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'School Id', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(cmp);
    fixture.detectChanges();
  }
  const answer = (url: string, body: object, status = 200) => {
    http.expectOne((q) => q.url === `${API}${url}`).flush(body, { status, statusText: 'x' });
    fixture.detectChanges();
  };
  afterEach(() => { http.verify(); clearSessions(); });

  // ------------------------------------------------------------------ events
  it('events: skeleton, asks for 5, shows the colour dot, title and when, with View All to the calendar', () => {
    setup(EventsWidgetComponent);
    expect(html().querySelector('[data-state=loading]')).not.toBeNull();
    const r = http.expectOne((q) => q.url === `${API}/api/SchoolEvent/upcoming`);
    expect(r.request.params.get('take')).toBe('5');
    r.flush(env([EVENT, TIMED]));
    fixture.detectChanges();
    expect(html().querySelectorAll('[data-event]').length).toBe(2);
    expect(html().querySelector('.dot')!.getAttribute('style')).toContain('rgb(139, 92, 246)');
    expect(html().textContent).toContain('Ongoing');
    expect(html().querySelector('a.all')!.getAttribute('href')).toBe('/calendar');
  });
  it('events: empty, error with retry, and locked', () => {
    setup(EventsWidgetComponent);
    answer('/api/SchoolEvent/upcoming', env([]));
    expect(html().querySelector('[data-state=empty]')!.textContent).toContain('No upcoming events');
    TestBed.resetTestingModule();
    setup(EventsWidgetComponent);
    answer('/api/SchoolEvent/upcoming', {}, 500);
    expect(html().querySelector('[data-state=error]')).not.toBeNull();
    (html().querySelector('[data-state=error] button') as HTMLButtonElement).click();
    answer('/api/SchoolEvent/upcoming', env([EVENT]));
    expect(html().querySelector('[data-event]')).not.toBeNull();
    TestBed.resetTestingModule();
    setup(EventsWidgetComponent);
    answer('/api/SchoolEvent/upcoming', { code: 'FEATURE_LOCKED' }, 403);
    expect(html().querySelector('app-dash-panel')).toBeNull();
  });

  // ------------------------------------------------------------------ notices
  it('notices: asks for the newest 5, shows title, audience and date, with View All to the notices page', () => {
    setup(NoticesWidgetComponent);
    const r = http.expectOne((q) => q.url === `${API}/api/Notice`);
    expect(r.request.params.get('take')).toBe('5');
    r.flush(env([NOTICE]));
    fixture.detectChanges();
    expect(html().querySelector('[data-notice="9"]')!.textContent).toContain('Winter break');
    expect(html().querySelector('[data-notice="9"]')!.textContent).toContain('Everyone');
    expect(html().textContent).not.toContain('Long text');
    expect(html().querySelector('a.all')!.getAttribute('href')).toBe('/notices');
  });
  it('notices: empty, error and locked are each their own', () => {
    setup(NoticesWidgetComponent);
    answer('/api/Notice', env([]));
    expect(html().querySelector('[data-state=empty]')!.textContent).toContain('No notices yet');
    TestBed.resetTestingModule();
    setup(NoticesWidgetComponent);
    answer('/api/Notice', {}, 500);
    expect(html().querySelector('[data-state=error]')).not.toBeNull();
    TestBed.resetTestingModule();
    setup(NoticesWidgetComponent);
    answer('/api/Notice', { code: 'FEATURE_LOCKED' }, 403);
    expect(html().querySelector('app-dash-panel')).toBeNull();
  });

  // ------------------------------------------------------------------ admissions
  it('admissions: name, number, class, date and the real status chip for every status, with View All to Admissions', () => {
    setup(AdmissionsWidgetComponent);
    const r = http.expectOne((q) => q.url === `${API}/api/Dashboard/school-admin/recent-admissions`);
    expect(r.request.params.get('take')).toBe('5');
    r.flush(env([ADMISSION(1, 'APPLICATION_SUBMITTED'), ADMISSION(2, 'ADMITTED'), ADMISSION(3, 'REJECTED'), ADMISSION(4, 'CANCELLED')]));
    fixture.detectChanges();
    const chips = Array.from(html().querySelectorAll('[data-status]'), (c) => c.textContent!.trim());
    expect(chips).toEqual(['Application added', 'Confirmed', 'Rejected', 'Cancelled']);
    const first = html().querySelector('[data-admission="1"]')!.textContent!;
    expect(first).toContain('Kid 1');
    expect(first).toContain('APP-1');
    expect(first).toContain('Class 5');
    expect(first).toContain('20 Dec 2026');
    expect(html().querySelector('a.all')!.getAttribute('href')).toBe('/admissions');
  });
  it('admissions: empty, error with retry and locked', () => {
    setup(AdmissionsWidgetComponent);
    answer('/api/Dashboard/school-admin/recent-admissions', env([]));
    expect(html().querySelector('[data-state=empty]')!.textContent).toContain('No admission applications yet');
    TestBed.resetTestingModule();
    setup(AdmissionsWidgetComponent);
    answer('/api/Dashboard/school-admin/recent-admissions', {}, 500);
    (html().querySelector('[data-state=error] button') as HTMLButtonElement).click();
    answer('/api/Dashboard/school-admin/recent-admissions', env([ADMISSION(1, 'ADMITTED')]));
    expect(html().querySelector('[data-admission]')).not.toBeNull();
    TestBed.resetTestingModule();
    setup(AdmissionsWidgetComponent);
    answer('/api/Dashboard/school-admin/recent-admissions', { code: 'FEATURE_LOCKED' }, 403);
    expect(html().querySelector('app-dash-panel')).toBeNull();
  });

  it('one card failing leaves another card alone', () => {
    setup(NoticesWidgetComponent);
    answer('/api/Notice', {}, 500);
    const notices = fixture;
    const events = TestBed.createComponent(EventsWidgetComponent);
    events.detectChanges();
    http.expectOne((q) => q.url === `${API}/api/SchoolEvent/upcoming`).flush(env([EVENT]));
    events.detectChanges();
    expect((events.nativeElement as HTMLElement).querySelector('[data-event]')).not.toBeNull();
    expect((notices.nativeElement as HTMLElement).querySelector('[data-state=error]')).not.toBeNull();
  });
});
