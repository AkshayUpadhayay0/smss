import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { FeatureService } from '../../../core/services/feature.service';
import { clearSessions, makeUser, seedSession } from '../../../core/testing/auth-test-utils';
import { envelope } from '../../../core/testing/onboarding-test-utils';
import { ChildDashboardComponent } from '../pages/child-dashboard/child-dashboard.component';
import { ParentLayoutComponent } from './parent-layout.component';

const API = environment.apiUrl;

describe('Parent screens: locked features', () => {
  let http: HttpTestingController;

  function setUp(openCodes: string[]) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', roles: ['Guardian'], userType: 'Guardian' }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(FeatureService).ensureLoaded().subscribe();
    http.expectOne(`${API}/api/SchoolFeatures/my`).flush(envelope(openCodes));
  }

  afterEach(() => clearSessions());

  it('leaves out the locked links and asks for no unread count', () => {
    setUp([]);
    const fixture = TestBed.createComponent(ParentLayoutComponent);
    fixture.detectChanges();
    const links = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[data-nav]'), (a) => a.getAttribute('data-nav'));
    expect(links).toEqual(['Family', 'Account']);
    http.verify();
  });

  it('keeps only Profile and Fees on the child page, and a typed tab of a locked feature opens the profile', () => {
    setUp([]);
    const fixture = TestBed.createComponent(ChildDashboardComponent);
    fixture.componentRef.setInput('studentId', 'S1');
    fixture.componentRef.setInput('tab', 'attendance');
    fixture.detectChanges();
    http.expectOne(`${API}/api/Family/children`).flush(envelope({ children: [{ studentId: 'S1', fullName: 'Aarav Rao' }] }));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(Array.from(el.querySelectorAll('[data-tab-button]'), (b) => b.getAttribute('data-tab-button'))).toEqual(['profile', 'fees']);
    http.expectOne(`${API}/api/Family/children/S1/profile`);
    http.expectNone((r) => r.url.includes('attendance'));
  });
});
