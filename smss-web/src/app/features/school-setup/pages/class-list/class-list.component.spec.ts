import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { YearContextService } from '../../../../core/services/year-context.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { ClassListComponent } from './class-list.component';

const API = environment.apiUrl;
const env = <T>(data: T, statusCode = 200) => ({ status: true, statusCode, message: 'ok', data });
const cls = (classId: number, className: string, sequenceOrder: number, statusName = 'Active') => ({ classId, schoolId: 'S', className, classCode: null, sequenceOrder, nextClassId: null, nextClassName: null, statusName, createdAt: '', updatedAt: '' });
const ALL = [cls(1, 'Class 1', 1), cls(2, 'Class 2', 2), cls(3, 'Class 3', 3)];
const YEARS = [
  { academicYearId: 5, yearName: '2025-26', isCurrent: false, isClosed: true, statusName: 'Active', startDate: '2025-04-01', endDate: '2026-03-31' },
  { academicYearId: 6, yearName: '2026-27', isCurrent: true, isClosed: false, statusName: 'Active', startDate: '2026-04-01', endDate: '2027-03-31' },
  { academicYearId: 7, yearName: '2027-28', isCurrent: false, isClosed: false, statusName: 'Active', startDate: '2027-04-01', endDate: '2028-03-31' },
];
const zero = { classesOffered: 0, sectionsOffered: 0, subjectsMapped: 0, feeStructures: 0, classTeachers: 0, timetables: 0, schedulesAssigned: 0, reportSchemes: 0, events: 0 };

describe('ClassListComponent: the viewed academic year', () => {
  let fixture: ComponentFixture<ClassListComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>;
  const ids = () => cmp()['pageRows']().map((r: { classId: number }) => r.classId);
  const addButton = () => el().querySelector('app-page-header app-button button') as HTMLButtonElement;

  /** Opens the page with the years given, viewing `pick` (default: the current one), the offered list the server answers for the viewed year. */
  function open(offered: unknown[], pick?: number, years: unknown[] = YEARS) {
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
    seedSession({ user: makeUser({ schoolId: 'S', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    if (pick) sessionStorage.setItem('smss.viewingYear', String(pick));   // an explicit pick of a year, as the header's selector stores it
    TestBed.inject(YearContextService);
    fixture = TestBed.createComponent(ClassListComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/AcademicYear`).flush(env(years));
    TestBed.tick();
    fixture.detectChanges();
    if ((years as unknown[]).length === 0) {   // no year known: the page asks for the school's classes twice (the master list and the "offered" list is the same)
      http.match((r) => r.url === `${API}/api/Classes`).forEach((r) => r.flush(env(ALL)));
      fixture.detectChanges();
      return;
    }
    const year = String(pick ?? 6);
    http.expectOne((r) => r.url === `${API}/api/Classes` && r.params.get('academicYearId') === null).flush(env(ALL));
    http.expectOne((r) => r.url === `${API}/api/Classes` && r.params.get('academicYearId') === year).flush(env(offered));
    fixture.detectChanges();
  }
  afterEach(() => {
    http.verify();
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
  });

  it('lists only the classes the viewed year offers; "All classes of the school" shows the rest with an In this year column', () => {
    open([cls(1, 'Class 1', 1)]);
    expect(ids()).toEqual([1]);
    el().querySelector<HTMLInputElement>('[data-toggle="all-classes"]')!.click();
    fixture.detectChanges();
    expect(ids()).toEqual([1, 2, 3]);
    expect(cmp()['pageRows']().map((r: { offeredLabel: string }) => r.offeredLabel)).toEqual(['Yes', 'No', 'No']);
    expect(el().textContent).toContain('In this year');
  });

  it('a year with nothing offered shows the empty state with Copy from previous year, Offer existing classes and Add Class', () => {
    open([], 7);
    http.expectOne(`${API}/api/AcademicYear/7/setup-summary`).flush(env({
      academicYearId: 7, yearName: '2027-28', isCurrent: false, isClosed: false, counts: zero,
      previousYear: { academicYearId: 6, yearName: '2026-27' }, previousCounts: { ...zero, classesOffered: 12 },
    }));
    fixture.detectChanges();
    expect(ids()).toEqual([]);
    expect(el().querySelector('[data-empty="title"]')!.textContent).toContain('Nothing set up in 2027-28 yet');
    expect(el().querySelector('[data-empty="previous"]')!.textContent).toContain('2026-27 has 12 classes');
    expect(el().querySelector('[data-action="copy"]')).not.toBeNull();
    expect(el().querySelector('[data-action="offer"]')).not.toBeNull();
    expect(el().querySelector('[data-action="add"]')).not.toBeNull();
  });

  it('switching the year reloads: the class offered in one year is not in the other', () => {
    open([cls(1, 'Class 1', 1)]);
    expect(ids()).toEqual([1]);
    TestBed.inject(YearContextService).select(7);
    TestBed.tick();
    http.expectOne((r) => r.url === `${API}/api/Classes` && r.params.get('academicYearId') === null).flush(env(ALL));
    http.expectOne((r) => r.url === `${API}/api/Classes` && r.params.get('academicYearId') === '7').flush(env([cls(2, 'Class 2', 2)]));
    fixture.detectChanges();
    expect(ids()).toEqual([2]);
    http.match(`${API}/api/AcademicYear/7/setup-summary`);   // none expected for a year that has data
  });

  it('Add Class sends the viewed year, and the new class is listed at once', () => {
    open([cls(1, 'Class 1', 1)], 7);
    addButton().click();
    fixture.detectChanges();
    const modal = el().querySelector('app-modal')!;
    const inputs = modal.querySelectorAll<HTMLInputElement>('input');
    inputs[0].value = 'Class 4'; inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
    const order = [...inputs].find((i) => i.type === 'number')!;
    order.value = '4'; order.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    [...modal.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Create')!.click();
    const post = http.expectOne((r) => r.method === 'POST' && r.url === `${API}/api/Classes`);
    expect(post.request.body).toMatchObject({ className: 'Class 4', sequenceOrder: 4, academicYearId: 7 });
    post.flush(env(cls(4, 'Class 4', 4), 201));
    fixture.detectChanges();
    expect(ids()).toContain(4);
  });

  it('in a closed year Add Class is off and the page says why; reading still works', () => {
    open([cls(1, 'Class 1', 1)], 5);
    expect(addButton().disabled).toBe(true);
    expect(el().querySelector('[data-year="closed"]')!.textContent).toContain('2025-26 is closed');
    expect(ids()).toEqual([1]);
  });

  it('with no academic year at all it says so and offers no Add', () => {
    open([], undefined, []);
    expect(el().querySelector('[data-year="none"]')).not.toBeNull();
    expect(addButton().disabled).toBe(true);
  });
});
