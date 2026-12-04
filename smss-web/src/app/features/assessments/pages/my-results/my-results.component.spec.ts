import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { MyResultsComponent } from './my-results.component';

const API = environment.apiUrl;
const env = <T>(data: T, statusCode = 200) => ({ status: true, statusCode, message: 'ok', data });
const res = (assessmentId: number, title: string, testDate: string, extra = {}) => ({
  assessmentId, title, assessmentTypeName: 'Class Test', subjectName: 'Maths', testDate, maxMarks: 20, obtainedMarks: 17.5, isAbsent: false, ...extra,
});

describe('MyResultsComponent', () => {
  let fixture: ComponentFixture<MyResultsComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>;

  function open(list: unknown[]) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Student', roles: ['Student'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MyResultsComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/Assessment/student/my`).flush(env(list));
    fixture.detectChanges();
  }
  afterEach(() => {
    http.match(`${environment.apiUrl}/api/Student/me/year`).forEach((r) => r.flush({ status: true, statusCode: 200, message: 'ok', data: { isCurrent: true, academicYearName: '2026-27' } }));
    http.verify();
    clearSessions();
  });

  it('lists the student\'s own results, most recent first, as obtained / max, with "Absent" when they missed the test', () => {
    open([res(1, 'Old quiz', '2026-09-01'), res(3, 'Absent test', '2026-10-20', { isAbsent: true, obtainedMarks: null }), res(2, 'Fractions', '2026-10-10', { subjectName: 'English', obtainedMarks: 9, maxMarks: 10 })]);
    const rows = cmp()['rows']();
    expect(rows.map((r: { title: string }) => r.title)).toEqual(['Absent test', 'Fractions', 'Old quiz']);
    expect(rows.map((r: { result: string }) => r.result)).toEqual(['Absent', '9 / 10', '17.5 / 20']);
    expect(rows[1].date).toBe('10 Oct 2026');
    expect(rows[1].typeName).toBe('Class Test');
    expect(rows[1].subjectName).toBe('English');
  });

  it('is read-only and shows nothing but the student\'s own marks: no average, rank or edit controls', () => {
    open([res(1, 'Quiz', '2026-10-10')]);
    expect(el().querySelectorAll('input, button, select, textarea')).toHaveLength(0);
    expect(el().textContent?.toLowerCase()).not.toMatch(/average|rank|class mean|position/);
  });

  it('says so when there are no results, and when they cannot be loaded', () => {
    open([]);
    expect(el().textContent).toContain('No test results yet');
  });

  it('shows an error note when the request fails', () => {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Student', roles: ['Student'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MyResultsComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/Assessment/student/my`).flush({ status: false, statusCode: 500, message: 'x', data: null }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el().textContent).toContain('could not be loaded');
  });

  it('names the year and says when the student is not in the current one', () => {
    open([]);
    http.expectOne(`${environment.apiUrl}/api/Student/me/year`).flush({ status: true, statusCode: 200, message: 'ok', data: { isCurrent: false, academicYearName: '2026-27', currentYearName: '2027-28', message: 'Not enrolled in 2027-28 yet; showing 2026-27.' } });
    TestBed.tick();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-banner="student-year"]')?.textContent).toContain('Not enrolled in 2027-28 yet; showing 2026-27.');
  });
});
