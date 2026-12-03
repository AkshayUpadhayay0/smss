import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { FeeStructureListComponent } from './fee-structure-list.component';

const API = environment.apiUrl;
const env = (data: unknown) => ({ status: true, statusCode: 200, message: 'ok', data });
const YEARS = [
  { academicYearId: 5, yearName: '2025-26', isCurrent: false, isClosed: true, statusName: 'Active', startDate: '2025-04-01', endDate: '2026-03-31' },
  { academicYearId: 6, yearName: '2026-27', isCurrent: true, isClosed: false, statusName: 'Active', startDate: '2026-04-01', endDate: '2027-03-31' },
  { academicYearId: 7, yearName: '2027-28', isCurrent: false, isClosed: false, statusName: 'Active', startDate: '2027-04-01', endDate: '2028-03-31' },
];
const zero = { classesOffered: 0, sectionsOffered: 0, subjectsMapped: 0, feeStructures: 0, classTeachers: 0, timetables: 0, schedulesAssigned: 0, reportSchemes: 0, events: 0 };
const structure = (id: number) => ({ feeStructureId: id, academicYearId: 6, academicYearName: '2026-27', classId: 1, className: 'Class 1', structureName: 'Class 1 Fees', lineCount: 2, statusName: 'Active', isActive: true });

describe('FeeStructureListComponent: the viewed academic year', () => {
  let fixture: ComponentFixture<FeeStructureListComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const addButton = () => el().querySelector('app-page-header app-button button') as HTMLButtonElement;

  function open(list: unknown[], pick?: number) {
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
    seedSession({ user: makeUser({ schoolId: 'S', roles: ['School Admin'] }) });
    if (pick) sessionStorage.setItem('smss.viewingYear', String(pick));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: '**', children: [] }])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FeeStructureListComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/AcademicYear`).flush(env(YEARS));
    TestBed.tick();
    fixture.detectChanges();
    const req = http.expectOne((r) => r.url === `${API}/api/FeeStructure`);
    expect(req.request.params.get('academicYearId')).toBe(String(pick ?? 6));   // the viewed year only, always explicit
    req.flush(env(list));
    fixture.detectChanges();
  }
  afterEach(() => {
    http.verify();
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
  });

  it('lists the viewed year only and offers Add', () => {
    open([structure(1)]);
    expect(el().textContent).toContain('Class 1 Fees');
    expect(addButton().disabled).toBe(false);
    expect(el().querySelector('[data-empty-state]')).toBeNull();
    http.expectNone((r) => r.url.includes('setup-summary'));
  });

  it('an empty year shows the shared empty state, and Copy opens the wizard with fee structures ticked and the percentage box', () => {
    open([], 7);
    http.expectOne(`${API}/api/AcademicYear/7/setup-summary`).flush(env({
      academicYearId: 7, yearName: '2027-28', isCurrent: false, isClosed: false, counts: zero,
      previousYear: { academicYearId: 6, yearName: '2026-27' }, previousCounts: { ...zero, feeStructures: 4 },
    }));
    fixture.detectChanges();
    expect(el().querySelector('[data-empty="previous"]')!.textContent).toContain('2026-27 has 4 fee structures');
    (el().querySelector('[data-action="copy"] button, [data-action="copy"]') as HTMLElement).click();
    fixture.detectChanges();
    const ticked = [...el().querySelectorAll<HTMLInputElement>('input[data-part]')].filter((i) => i.checked).map((i) => i.dataset['part']);
    expect(ticked).toEqual(['FEE_STRUCTURES']);
    expect(el().querySelector('input[data-percent]')).not.toBeNull();
  });

  it('in a closed year Add is off and the page says why', () => {
    open([structure(1)], 5);
    expect(addButton().disabled).toBe(true);
    expect(el().querySelector('[data-year="closed"]')!.textContent).toContain('2025-26 is closed');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    const toggle = [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Deactivate'))!;
    expect(toggle.disabled).toBe(true);
    addButton().click();
    expect(navigate).not.toHaveBeenCalled();
  });
});
