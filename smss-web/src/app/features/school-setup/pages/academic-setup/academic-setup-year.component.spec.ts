import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { YearContextService } from '../../../../core/services/year-context.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { AcademicSetupComponent } from './academic-setup.component';

const API = environment.apiUrl;
const env = (data: unknown) => ({ status: true, statusCode: 200, message: 'ok', data });
const YEARS = [
  { academicYearId: 6, yearName: '2025-26', isCurrent: false, isClosed: false, statusName: 'Active', startDate: '2025-04-01', endDate: '2026-03-31' },
  { academicYearId: 7, yearName: '2026-27', isCurrent: true, isClosed: false, statusName: 'Active', startDate: '2026-04-01', endDate: '2027-03-31' },
];
const offering = (id: number, name: string) => ({ academicYearId: id, yearName: name, isCurrent: id === 7, isClosed: false, offeredClasses: 0, offeredSections: 0, classes: [] });

describe('AcademicSetupComponent follows the viewing year', () => {
  let fixture: ComponentFixture<AcademicSetupComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;

  afterEach(() => {
    http.verify();
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
  });

  function load(id: number, name: string) {
    http.expectOne(`${API}/api/AcademicSetup/years/${id}/copy-log`).flush(env([]));
    http.expectOne(`${API}/api/AcademicSetup/years/${id}/classes`).flush(env(offering(id, name)));
    fixture.detectChanges();
  }

  it('has no year picker of its own: it sets up the year chosen in the top bar and reloads when that changes', async () => {
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
    seedSession({ user: makeUser({ schoolId: 'S', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const years = TestBed.inject(YearContextService);
    fixture = TestBed.createComponent(AcademicSetupComponent);
    fixture.detectChanges();
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env(YEARS)));
    TestBed.tick();
    fixture.detectChanges();
    load(7, '2026-27');
    expect(el().querySelector('.year-bar app-select')).toBeNull();
    expect(el().querySelector('[data-year="setting-up"]')!.textContent).toContain('2026-27');

    years.select(6);
    TestBed.tick();
    fixture.detectChanges();
    load(6, '2025-26');
    await fixture.whenStable();
    expect(el().querySelector('[data-year="setting-up"]')!.textContent).toContain('2025-26');
  });
});
