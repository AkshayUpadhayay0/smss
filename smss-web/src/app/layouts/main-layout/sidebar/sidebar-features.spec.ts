import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { FEATURES } from '../../../core/config/features';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { FeatureService } from '../../../core/services/feature.service';
import { clearSessions, makeUser, seedSession } from '../../../core/testing/auth-test-utils';
import { envelope } from '../../../core/testing/onboarding-test-utils';
import { SidebarComponent } from './sidebar.component';

const MY = `${environment.apiUrl}/api/SchoolFeatures/my`;

describe('SidebarComponent: locked features', () => {
  let http: HttpTestingController;

  function open(roles: string[], openCodes: string[]) {
    clearSessions();
    seedSession({ user: makeUser({ roles, schoolId: 'S', userType: 'Employee' }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(FeatureService).ensureLoaded().subscribe();
    http.expectOne(MY).flush(envelope(openCodes));
    const fixture = TestBed.createComponent(SidebarComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const entry = (el: HTMLElement, label: string) =>
    Array.from(el.querySelectorAll<HTMLElement>('.link')).find((e) => e.querySelector('.label')?.textContent?.trim() === label) ?? null;

  afterEach(() => clearSessions());

  it('shows staff a locked entry with a lock, and the popup when it is clicked', () => {
    const el = open(['School Admin'], []);
    const finance = entry(el, 'Finance')!;
    expect(finance.classList).toContain('paid');
    finance.click();
    const dialog = TestBed.inject(ConfirmDialogService).state()!;
    expect(dialog.message).toBe('This feature is only available in the paid version.');
    expect(dialog.cancelText).toBe('');
  });

  it('shows no lock on features the school has', () => {
    const el = open(['School Admin'], Object.values(FEATURES));
    expect(el.querySelectorAll('.link.paid').length).toBe(0);
    expect(entry(el, 'Finance')).not.toBeNull();
  });

  it('hides a locked entry from a student altogether', () => {
    const el = open(['Student'], []);
    expect(el.querySelectorAll('.link.paid').length).toBe(0);
    expect(el.querySelector('a[href="/my-report-cards"]')).toBeNull();
    expect(el.textContent).not.toContain('Report Cards');
  });

  it('with everything locked, staff keep Dashboard, School Setup, School Profile and the student list without a lock', () => {
    const el = open(['School Admin'], []);
    for (const label of ['Dashboard', 'School Setup', 'School Profile', 'Students']) {
      expect(entry(el, label)?.classList, label).not.toContain('paid');
    }
    for (const label of ['Finance', 'Calendar']) {
      expect(entry(el, label)!.classList, label).toContain('paid');
    }
  });

  it('with everything locked, a student keeps only the dashboard, the profiles and their fees', () => {
    const el = open(['Student'], []);
    expect(Array.from(el.querySelectorAll('.link .label'), (l) => l.textContent?.trim())).toEqual(['Dashboard', 'School Profile', 'My Profile', 'My Fees']);
  });
});
