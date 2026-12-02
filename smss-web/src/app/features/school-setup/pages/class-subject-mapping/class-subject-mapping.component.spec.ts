import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { YearContextService } from '../../../../core/services/year-context.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { AcademicYear } from '../../models/academic-year.model';
import { ClassSubjectMappingComponent } from './class-subject-mapping.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const year = (id: number, name: string, extra: Partial<AcademicYear> = {}): AcademicYear => ({
  academicYearId: id, schoolId: 'S', yearName: name, startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: false, statusName: 'Active', createdAt: '', updatedAt: '',
  state: 'PAST', isClosed: false, usage: {} as AcademicYear['usage'], ...extra,
});
const CUR = year(2, '2026-27', { isCurrent: true, state: 'CURRENT' });
const NEXT = year(3, '2027-28', { state: 'UPCOMING' });

describe('ClassSubjectMappingComponent (the viewed academic year)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ClassSubjectMappingComponent>;
  let years: YearContextService;
  const el = () => fixture.nativeElement as HTMLElement;

  function start(yearsAnswer: AcademicYear[] | 'fail') {
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Employee', roles: ['School Admin'] }) });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: '**', children: [] }])] });
    http = TestBed.inject(HttpTestingController);
    years = TestBed.inject(YearContextService);
    fixture = TestBed.createComponent(ClassSubjectMappingComponent);
    fixture.detectChanges();
    const req = http.expectOne(`${API}/api/AcademicYear`);
    if (yearsAnswer === 'fail') req.flush({ message: 'x' }, { status: 500, statusText: 'err' });
    else req.flush(env(yearsAnswer));
    TestBed.tick();
    fixture.detectChanges();
  }

  function flushLookups() {
    http.expectOne(`${API}/api/Classes`).flush(env([{ classId: 5, schoolId: 'S', className: 'Class 5', sequenceOrder: 5, statusName: 'Active' }]));
    http.expectOne((r) => r.url === `${API}/api/Subjects`).flush(env([{ subjectId: 11, subjectName: 'Maths', subjectCode: 'MA', statusName: 'Active' }, { subjectId: 12, subjectName: 'Science', subjectCode: 'SC', statusName: 'Active' }]));
    fixture.detectChanges();
  }

  function pickClass() {
    const select = el().querySelector<HTMLSelectElement>('select')!;
    select.value = '5';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
  });

  it('asks for the class subjects of the VIEWED year with an explicit id, never without one', () => {
    start([CUR, NEXT]);
    flushLookups();
    expect(el().textContent).toContain('Academic year: 2026-27');
    pickClass();
    const req = http.expectOne((r) => r.url === `${API}/api/ClassSubjects`);
    expect(req.request.params.get('classId')).toBe('5');
    expect(req.request.params.get('academicYearId')).toBe('2');
    req.flush(env([]));
  });

  it('follows the top-bar selector: another viewed year reloads THAT year for the class on screen', async () => {
    start([CUR, NEXT]);
    flushLookups();
    pickClass();
    http.expectOne((r) => r.url === `${API}/api/ClassSubjects`).flush(env([]));

    years.select(3);
    TestBed.tick();
    await fixture.whenStable();
    const again = http.expectOne((r) => r.url === `${API}/api/ClassSubjects`);
    expect(again.request.params.get('academicYearId')).toBe('3');
    again.flush(env([]));
    fixture.detectChanges();
    expect(el().textContent).toContain('Academic year: 2027-28');
  });

  it('saves into the viewed year only: the request carries its id', () => {
    start([CUR, NEXT]);
    flushLookups();
    pickClass();
    http.expectOne((r) => r.url === `${API}/api/ClassSubjects`).flush(env([]));
    fixture.detectChanges();
    const boxes = el().querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    boxes[0].click();
    fixture.detectChanges();
    [...el().querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save')!.click();
    const post = http.expectOne(`${API}/api/ClassSubjects/bulk`);
    expect(post.request.body).toEqual({ classId: 5, subjectIds: [11], academicYearId: 2 });
    post.flush(env([]));
  });

  it('without a year (none exist, or they could not load) it says so and sends nothing at all', () => {
    start('fail');
    flushLookups();   // the class and subject lists are plain reads; the mapping itself is never requested
    expect(el().querySelector('[data-state="no-year"]')).not.toBeNull();
    expect(el().querySelector('select')).toBeNull();   // no class picker: there is nothing to pick a class for
    http.expectNone((r) => r.url.includes('/api/ClassSubjects'));
  });
});
