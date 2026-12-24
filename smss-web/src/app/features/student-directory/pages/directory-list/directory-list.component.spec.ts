import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { DirectoryPage } from '../../models/student-directory.model';
import { DirectoryProfileComponent } from '../directory-profile/directory-profile.component';
import { DirectoryListComponent } from './directory-list.component';

const API = environment.apiUrl;
const LIST = `${API}/api/Student/directory`;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const student = { studentId: 'APS001ST001', admissionNumber: 'ADMNO20260001', fullName: 'Asha Rao', dateOfBirth: '2018-03-03', primaryGuardianName: 'Meena Rao', rollNumber: '4', className: 'Class 3', sectionName: 'A', academicYearName: '2026-27' };
const PAGE: DirectoryPage = { total: 1, page: 1, pageSize: 25, students: [student] };
const SECTIONS = [{ sectionId: 31, schoolId: 'S', classId: 3, className: 'Class 3', sectionName: 'A', statusName: 'Active' }];

describe('Student directory', () => {
  let http: HttpTestingController;

  function setup(): void {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Employee', roles: ['Admission Staff'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
  }
  afterEach(() => {
    http.verify();
    clearSessions();
  });

  function openList(page: DirectoryPage = PAGE): ComponentFixture<DirectoryListComponent> {
    setup();
    const fixture = TestBed.createComponent(DirectoryListComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/Sections`).flush(env(SECTIONS));
    http.expectOne((r) => r.url === LIST).flush(env(page));
    fixture.detectChanges();
    return fixture;
  }

  it('lists the students with a link to the read-only profile and no actions', () => {
    const el = openList().nativeElement as HTMLElement;
    const row = el.querySelector('[data-student="APS001ST001"]')!;
    expect(row.textContent).toContain('Asha Rao');
    expect(row.textContent).toContain('Meena Rao');
    expect(row.textContent).toContain('Class 3 – A');
    expect(row.querySelector('a')!.getAttribute('href')).toBe('/student-directory/APS001ST001');
    expect(el.querySelector('tbody button')).toBeNull();
  });

  it('says so when nobody is enrolled, and when nothing matches a search', () => {
    const fixture = openList({ ...PAGE, total: 0, students: [] });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-state="empty"]')!.textContent).toContain('No student is enrolled');
    const input = el.querySelector('.search input') as HTMLInputElement;
    input.value = 'zzz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const request = http.expectOne((r) => r.url === LIST);
    expect(request.request.params.get('search')).toBe('zzz');
    request.flush(env({ ...PAGE, total: 0, students: [] }));
    fixture.detectChanges();
    expect(el.querySelector('[data-state="empty"]')!.textContent).toContain('Nothing matches');
  });

  it('offers Try again when the list cannot be loaded', () => {
    setup();
    const fixture = TestBed.createComponent(DirectoryListComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/Sections`).flush(env(SECTIONS));
    http.expectOne((r) => r.url === LIST).flush({ status: false, statusCode: 500, message: 'x', data: null }, { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('could not be loaded');
  });

  it('the profile shows the identification fields, read only', () => {
    setup();
    const fixture = TestBed.createComponent(DirectoryProfileComponent);
    fixture.componentRef.setInput('studentId', 'APS001ST001');
    fixture.detectChanges();
    http.expectOne(`${LIST}/APS001ST001`).flush(env({ ...student, admissionDate: '2026-04-01', statusName: 'Active' }));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Meena Rao');
    expect(el.textContent).toContain('ADMNO20260001');
    expect(el.querySelectorAll('input, button').length).toBe(0);
  });

  it('an unknown student says it was not found', () => {
    setup();
    const fixture = TestBed.createComponent(DirectoryProfileComponent);
    fixture.componentRef.setInput('studentId', 'NOPE');
    fixture.detectChanges();
    http.expectOne(`${LIST}/NOPE`).flush({ status: false, statusCode: 404, message: 'Student not found.', data: null }, { status: 404, statusText: 'nf' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-state="not-found"]')).not.toBeNull();
  });
});
