import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../environments/environment';
import { DashboardPageComponent } from '../../features/dashboard/pages/dashboard-page/dashboard-page.component';
import { searchNav } from '../../layouts/main-layout/nav.config';
import { FEATURES, featureForUrl } from '../config/features';
import { FeatureService } from '../services/feature.service';
import { clearSessions, makeUser, seedSession } from '../testing/auth-test-utils';
import { envelope } from '../testing/onboarding-test-utils';
import { featureGuard } from './feature.guard';

const MY = `${environment.apiUrl}/api/SchoolFeatures/my`;

@Component({ template: '' })
class BlankComponent {}

describe('featureGuard', () => {
  let http: HttpTestingController;
  let router: Router;

  function setUp(roles: string[]) {
    clearSessions();
    seedSession({ user: makeUser({ roles, schoolId: 'S', userType: 'Employee' }) });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          {
            path: '',
            canActivateChild: [featureGuard],
            children: [
              { path: 'dashboard', component: DashboardPageComponent },
              { path: 'feature-locked', component: BlankComponent },
              { path: 'inventory', component: BlankComponent },
              { path: 'finance/expenses', component: BlankComponent },
              { path: 'notices/my', component: BlankComponent },
            ],
          },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  }

  /** Navigates, answers the one feature-list request with `open`, and returns where the user ended up. */
  async function visit(url: string, open: string[] | null) {
    const done = router.navigateByUrl(url);
    await settle(open);
    await done;
    return router.url;
  }

  async function settle(open: string[] | null) {
    for (let i = 0; i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      for (const req of http.match(MY)) {
        if (open) req.flush(envelope(open));
        else req.flush('down', { status: 500, statusText: 'Server Error' });
      }
    }
  }

  afterEach(() => clearSessions());

  it('knows which screens belong to which feature', () => {
    expect(featureForUrl('/finance/expenses?month=2026-12')).toBe(FEATURES.FINANCE);
    expect(featureForUrl('/examinations')).toBe(FEATURES.EXAMINATIONS);
    expect(featureForUrl('/fee-setup/fee-types')).toBe(FEATURES.FEE_SETUP);
    expect(featureForUrl('/transport/live')).toBe(FEATURES.LIVE_TRACKING);
    expect(featureForUrl('/transport/areas')).toBe(FEATURES.TRANSPORT);
    expect(featureForUrl('/students/import')).toBe(FEATURES.STUDENTS);
    expect(featureForUrl('/family/calendar')).toBe(FEATURES.CALENDAR);
    expect(featureForUrl('/assessments/my')).toBe(FEATURES.ASSESSMENTS);
    // The student list and profile stay readable, and the receipts reachable, whatever is locked.
    for (const url of ['/dashboard', '/school-profile', '/school-setup/periods', '/students', '/students/DPS001ST001', '/my-fees', '/my-student-profile']) {
      expect(featureForUrl(url), url).toBeNull();
    }
    expect(featureForUrl('/financeX')).toBeNull();
  });

  it('sends staff who type a locked URL to the paid-version page', async () => {
    setUp(['School Admin']);
    expect(await visit('/finance/expenses', [])).toBe('/feature-locked');
  });

  it('lets an open feature and an unrelated page through', async () => {
    setUp(['School Admin']);
    expect(await visit('/finance/expenses', ['FINANCE', 'NOTICES'])).toBe('/finance/expenses');
    expect(await visit('/notices/my', null)).toBe('/notices/my');
  });

  it('keeps the screens as they are when the list cannot be read (the API still refuses)', async () => {
    setUp(['School Admin']);
    expect(await visit('/finance/expenses', null)).toBe('/finance/expenses');
  });

  it('shows a Store Keeper with Inventory locked the locked page, without a redirect loop', async () => {
    setUp(['Store Keeper']);
    const harness = await RouterTestingHarness.create();
    const done = harness.navigateByUrl('/dashboard'); // the dashboard sends a Store Keeper on to /inventory
    await settle([]);
    await done;
    harness.detectChanges();
    await settle([]);
    expect(router.url).toBe('/feature-locked');
  });

  it('leaves locked entries out of the search when asked to (parents and students)', () => {
    const locked = (route: string) => featureForUrl(route) === FEATURES.EXAMINATIONS;
    const all = searchNav('report', ['Student']).map((h) => h.route);
    const filtered = searchNav('report', ['Student'], true, 8, locked).map((h) => h.route);
    expect(all).toContain('/my-report-cards');
    expect(filtered).not.toContain('/my-report-cards');
  });

  it('asks nothing for a Super Admin', () => {
    setUp(['Super Admin']);
    TestBed.inject(FeatureService).ensureLoaded().subscribe();
    http.expectNone(MY);
  });
});
