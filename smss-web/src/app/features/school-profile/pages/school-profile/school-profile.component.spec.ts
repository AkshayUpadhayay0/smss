import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { YearContextService } from '../../../../core/services/year-context.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { SchoolProfileComponent } from './school-profile.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const yr = (id: number, name: string, isCurrent: boolean) => ({ academicYearId: id, schoolId: 'S', yearName: name, startDate: '2026-04-01', endDate: '2027-03-31', isCurrent, statusName: 'Active', state: isCurrent ? 'CURRENT' : 'PAST', isClosed: false, usage: {}, createdAt: '', updatedAt: '' });
const stats = (name: string, students: number) => ({ academicYearName: name, totalStudents: students, totalEmployees: 12, totalClasses: 5, totalSections: 8 });

describe('SchoolProfileComponent head counts', () => {
  let http: HttpTestingController;
  afterEach(() => clearSessions());

  it('follow the viewing year and are labelled with it', () => {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Employee', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(SchoolProfileComponent);
    const tick = () => { TestBed.tick(); fixture.detectChanges(); };
    const mine = () => http.expectOne((r) => r.url === `${API}/api/SchoolRegistration/me/stats`);
    const cards = () => (fixture.componentInstance as unknown as { statCards: () => { label: string; value: string }[] }).statCards();

    fixture.detectChanges();
    http.expectOne(`${API}/api/AcademicYear`).flush(env([yr(1, '2025-26', false), yr(2, '2026-27', true)]));
    tick();
    const first = mine();
    expect(first.request.params.get('academicYearId')).toBe('2');
    first.flush(env(stats('2026-27', 40)));
    expect(cards().map((c) => c.label)).toEqual(['Students in 2026-27', 'Total Employees', 'Classes in 2026-27', 'Sections in 2026-27']);

    TestBed.inject(YearContextService).select('1');
    tick();
    const second = mine();
    expect(second.request.params.get('academicYearId')).toBe('1');
    second.flush(env(stats('2025-26', 31)));
    expect(cards()[0]).toMatchObject({ label: 'Students in 2025-26', value: '31' });
  });
});
