import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { YearContextService } from '../../../../core/services/year-context.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { AcademicYear, YearSetupCounts, YearSetupSummary } from '../../models/academic-year.model';
import { SetupArea, YearEmptyStateComponent } from './year-empty-state.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const year = (id: number, name: string, extra: Partial<AcademicYear> = {}): AcademicYear => ({
  academicYearId: id, schoolId: 'S', yearName: name, startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: false, statusName: 'Active', createdAt: '', updatedAt: '',
  state: 'PAST', isClosed: false, usage: {} as AcademicYear['usage'], ...extra,
});
const PREV = year(2, '2026-27', { isCurrent: true, state: 'CURRENT' });
const NEXT = year(3, '2027-28', { startDate: '2027-04-01', endDate: '2028-03-31', state: 'UPCOMING' });
const zero: YearSetupCounts = { classesOffered: 0, sectionsOffered: 0, subjectsMapped: 0, feeStructures: 0, classTeachers: 0, timetables: 0, schedulesAssigned: 0, reportSchemes: 0, events: 0 };
const summary = (extra: Partial<YearSetupSummary> = {}): YearSetupSummary => ({
  academicYearId: 3, yearName: '2027-28', isCurrent: false, isClosed: false, counts: zero,
  previousYear: { academicYearId: 2, yearName: '2026-27' }, previousCounts: { ...zero, classesOffered: 12, feeStructures: 5 }, ...extra,
});

describe('YearEmptyStateComponent (a year with nothing set up)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<YearEmptyStateComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  function start(area: SetupArea, yearId: number | null = 3) {
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Employee', roles: ['School Admin'] }) });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: '**', children: [] }])] });
    http = TestBed.inject(HttpTestingController);
    const years = TestBed.inject(YearContextService);
    TestBed.tick();
    http.expectOne(`${API}/api/AcademicYear`).flush(env([PREV, NEXT]));
    TestBed.tick();
    expect(years.allYears()).toHaveLength(2);
    fixture = TestBed.createComponent(YearEmptyStateComponent);
    fixture.componentRef.setInput('area', area);
    fixture.componentRef.setInput('yearId', yearId);
    fixture.detectChanges();
  }
  const answer = (s: YearSetupSummary, id = 3) => {
    http.expectOne(`${API}/api/AcademicYear/${id}/setup-summary`).flush(env(s));
    fixture.detectChanges();
  };
  afterEach(() => {
    http.verify();
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
  });

  it('shows the empty state, what the previous year has, and a Copy button', () => {
    start('classes');
    expect(el().querySelector('[data-empty-state]')).toBeNull();            // nothing while the answer is on its way
    answer(summary());
    expect(el().querySelector('[data-empty="title"]')!.textContent).toContain('Nothing set up in 2027-28 yet');
    expect(el().querySelector('[data-empty="text"]')!.textContent).toContain('no classes in 2027-28');
    expect(el().querySelector('[data-empty="previous"]')!.textContent).toContain('2026-27 has 12 classes');
    expect(el().querySelector('[data-action="copy"]')).not.toBeNull();
  });

  it('shows nothing at all when the year has data for this screen', () => {
    start('classes');
    answer(summary({ counts: { ...zero, classesOffered: 4 } }));
    expect(el().querySelector('[data-empty-state]')).toBeNull();
    expect(el().querySelector('[data-action="copy"]')).toBeNull();
  });

  it('each screen looks at its own area: fee structures are empty although classes exist', () => {
    start('feeStructures');
    answer(summary({ counts: { ...zero, classesOffered: 4 } }));
    expect(el().querySelector('[data-empty="title"]')).not.toBeNull();
    expect(el().querySelector('[data-empty="previous"]')!.textContent).toContain('2026-27 has 5 fee structures');
  });

  it('Copy opens the year-copy wizard on the previous year with this screen\'s part ticked (and no other)', () => {
    start('classes');
    answer(summary());
    (el().querySelector('[data-action="copy"] button, button[data-action="copy"], [data-action="copy"]') as HTMLElement).click();
    fixture.detectChanges();
    const wizard = el().querySelector('[data-wizard]');
    expect(wizard).not.toBeNull();
    expect((el().querySelector('[data-source]') as HTMLSelectElement).value).toBe('2');                // the previous year, preselected
    const ticked = [...el().querySelectorAll<HTMLInputElement>('input[data-part]')].filter((i) => i.checked).map((i) => i.dataset['part']);
    expect(ticked).toEqual(['CLASSES_SECTIONS']);
  });

  it('a closed year only explains: no Copy, no add', () => {
    start('classes');
    answer(summary({ isClosed: true }));
    expect(el().querySelector('[data-empty="closed"]')!.textContent).toContain('is closed');
    expect(el().querySelector('[data-action="copy"]')).toBeNull();
  });

  it('the school\'s first year has nothing to copy from', () => {
    start('classes');
    answer(summary({ previousYear: null, previousCounts: null }));
    expect(el().querySelector('[data-empty="first"]')).not.toBeNull();
    expect(el().querySelector('[data-action="copy"]')).toBeNull();
  });

  it('no Copy when the previous year has none of this area either', () => {
    start('classes');
    answer(summary({ previousCounts: zero }));
    expect(el().querySelector('[data-empty="title"]')).not.toBeNull();
    expect(el().querySelector('[data-action="copy"]')).toBeNull();
  });

  it('a report-scheme screen explains but offers no copy (there is no year-copy part for them yet)', () => {
    start('reportSchemes');
    answer(summary({ previousCounts: { ...zero, reportSchemes: 3 } }));
    expect(el().querySelector('[data-empty="previous"]')!.textContent).toContain('3 report schemes');
    expect(el().querySelector('[data-action="copy"]')).toBeNull();
  });

  it('a failed read shows nothing (the screen keeps its own message)', () => {
    start('classes');
    http.expectOne(`${API}/api/AcademicYear/3/setup-summary`).flush({ message: 'x' }, { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(el().querySelector('[data-empty-state]')).toBeNull();
  });

  it('reads again when the viewed year changes, and not at all without a year', () => {
    start('classes', null);
    http.expectNone((r) => r.url.includes('setup-summary'));
    fixture.componentRef.setInput('yearId', 3);
    fixture.detectChanges();
    answer(summary());
    expect(el().querySelector('[data-empty="title"]')).not.toBeNull();
    fixture.componentRef.setInput('yearId', 2);
    fixture.detectChanges();
    expect(el().querySelector('[data-empty-state]')).toBeNull();   // the old answer is forgotten at once
    answer(summary({ academicYearId: 2, yearName: '2026-27', counts: { ...zero, classesOffered: 12 }, previousYear: null, previousCounts: null }), 2);
    expect(el().querySelector('[data-empty-state]')).toBeNull();
  });
});
