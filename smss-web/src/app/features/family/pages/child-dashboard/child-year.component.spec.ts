import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { ChildDashboardComponent } from './child-dashboard.component';

const MSG = 'Not enrolled in 2027-28 yet; showing 2026-27.';
const child = { studentId: 'S1', fullName: 'Aarav Rao', admissionNumber: 'A1', statusName: 'Active', className: 'Class 3', sectionName: 'A', academicYearName: '2026-27', yearNotice: MSG, chipState: 'PENDING_PROMOTION', readOnly: true, feeDueNow: 0 };

describe('ChildDashboardComponent: the one year rule', () => {
  let http: HttpTestingController;

  function open(tab: string) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Guardian', roles: ['Guardian'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ChildDashboardComponent);
    fixture.componentRef.setInput('studentId', 'S1');
    fixture.componentRef.setInput('tab', tab);
    fixture.detectChanges();
    http.expectOne(`${environment.apiUrl}/api/Family/children`).flush({ status: true, statusCode: 200, message: 'ok', data: { children: [child], feeTile: { allPaid: true, totalDueNow: 0, children: [] } } });
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  afterEach(() => { http.verify(); clearSessions(); });

  for (const tab of ['homework', 'timetable']) {
    it(`the ${tab} tab shows only the message when the child is not in the current year, and asks for nothing`, () => {
      const el = open(tab);
      expect(el.querySelector('[data-state="not-current"]')?.textContent).toContain(MSG);
      expect(el.querySelector('[data-banner="student-year"]')?.textContent).toContain(MSG);
      expect(el.textContent).toContain('2026-27');
    });
  }
});
