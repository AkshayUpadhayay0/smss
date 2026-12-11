import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { YearContextService } from '../../../../core/services/year-context.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { SectionListComponent } from './section-list.component';

const API = environment.apiUrl;
const env = <T>(data: T, statusCode = 200) => ({ status: true, statusCode, message: 'ok', data });

const sec = (sectionId: number, classId: number, className: string, sectionName: string, statusName = 'Active') => ({
  sectionId, schoolId: 'S', classId, className, classSequenceOrder: classId, sectionName, maxStrength: 40, statusName, createdAt: '', updatedAt: '',
});
const SECTIONS = [sec(1, 10, 'Class 1', 'A'), sec(2, 10, 'Class 1', 'B'), sec(3, 11, 'Class 2', 'A', 'Inactive')];
const OFFERED = SECTIONS;   // in the class teacher tests every section runs in the viewed year; the year-aware tests at the end use their own list
const YEARS = [
  { academicYearId: 5, yearName: '2025-26', isCurrent: false, statusName: 'Active' },
  { academicYearId: 6, yearName: '2026-27', isCurrent: true, statusName: 'Active' },
];
const TEACHERS = [
  { employeeId: 'S001EM001', fullName: 'Anita Verma', designationName: 'Teacher' },
  { employeeId: 'S001EM002', fullName: 'Bharat Rao', designationName: 'Teacher' },
];
const ct = (sectionId: number, classId: number, employeeId: string | null, name: string | null, sectionName = 'A') => ({
  classId, className: 'Class 1', sectionId, sectionName, assignmentId: employeeId ? 100 + sectionId : null, employeeId, employeeName: name, hasClassTeacher: !!employeeId,
});
const LIST = (...sections: ReturnType<typeof ct>[]) => ({ academicYearId: 6, academicYearName: '2026-27', sections, unassignedCount: sections.filter((s) => !s.hasClassTeacher).length });

describe('SectionListComponent: class teachers', () => {
  let fixture: ComponentFixture<SectionListComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>;
  const row = (id: number) => cmp()['pageRows']().find((r: { sectionId: number }) => r.sectionId === id);

  function open(list = LIST(ct(1, 10, 'S001EM001', 'Anita Verma'), ct(2, 10, null, null, 'B')), offeredList: unknown = OFFERED) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SectionListComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/Sections`).flush(env(SECTIONS));
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env(YEARS)));   // the header's viewing year and this page's own option list both ask
    TestBed.tick();
    answer(list);
    offered(offeredList);
  }
  /** The page also asks which sections the viewed year OFFERS (the same endpoint with the year) and shows only those unless "All sections" is ticked. */
  function offered(list: unknown) {
    const r = http.expectOne((x) => x.url === `${API}/api/Sections` && x.params.get('academicYearId') === '6');
    r.flush(env(list));
    fixture.detectChanges();
  }
  function answer(list: unknown) {
    const l = http.expectOne((r) => r.url === `${API}/api/ClassTeacher`);
    expect(l.request.params.get('academicYearId')).toBe('6');
    l.flush(env(list));
    http.expectOne(`${API}/api/ClassTeacher/eligible-teachers`).flush(env(TEACHERS));
    fixture.detectChanges();
  }
  afterEach(() => {
    http.verify();
    clearSessions();
  });

  it('loads the CURRENT year\'s class teachers and shows each active section\'s teacher; an inactive section gets no dropdown', () => {
    open();
    expect(cmp()['yearControl'].value).toBe('6');
    expect(row(1).classTeacherId).toBe('S001EM001');
    expect(row(1).classTeacher).toBe('Anita Verma');
    expect(row(3).classTeacherId).toBe('');                       // inactive: never a teacher
    expect(el().querySelectorAll('app-select.teacher-select')).toHaveLength(2);   // sections 1 and 2 only
  });

  it('flags the sections without a class teacher, per row and in a banner', () => {
    open();
    const flags = [...el().querySelectorAll('.teacher-cell .flag')].map((f) => f.textContent?.trim());
    expect(flags).toEqual(['Missing']);                           // only section 2
    expect(el().textContent).toContain('1 active section has no class teacher yet for this year');
  });

  it('no banner when every active section has a class teacher', () => {
    open(LIST(ct(1, 10, 'S001EM001', 'Anita Verma'), ct(2, 10, 'S001EM002', 'Bharat Rao', 'B')));
    expect(el().textContent).not.toContain('no class teacher yet');
    expect(el().querySelector('.flag')).toBeNull();
  });

  it('the dropdown offers exactly the eligible teachers the server returned', () => {
    open();
    expect(cmp()['teacherOptions'](row(2)).map((o: { value: string }) => o.value)).toEqual(['S001EM001', 'S001EM002']);
  });

  it('a teacher who is no longer eligible still shows against their section (disabled option), so the admin can see and replace them', () => {
    open(LIST(ct(1, 10, 'S001EM009', 'Farid Khan'), ct(2, 10, null, null, 'B')));
    const options = cmp()['teacherOptions'](row(1));
    expect(options[0]).toMatchObject({ value: 'S001EM009', disabled: true });
    expect(options[0].label).toContain('no longer eligible');
  });

  it('choosing a teacher assigns for the chosen year / class / section in ONE call, then refreshes', () => {
    open();
    cmp()['onTeacherChange'](row(2), 'S001EM002');
    const req = http.expectOne(`${API}/api/ClassTeacher/assign`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ academicYearId: 6, classId: 10, sectionId: 2, employeeId: 'S001EM002' });
    req.flush(env({ assignmentId: 7, employeeName: 'Bharat Rao' }));
    answer(LIST(ct(1, 10, 'S001EM001', 'Anita Verma'), ct(2, 10, 'S001EM002', 'Bharat Rao', 'B')));
    expect(row(2).classTeacher).toBe('Bharat Rao');
    expect(el().textContent).not.toContain('no class teacher yet');
  });

  it('reassigning is the same single call (the server keeps the history)', () => {
    open();
    cmp()['onTeacherChange'](row(1), 'S001EM002');
    const req = http.expectOne(`${API}/api/ClassTeacher/assign`);
    expect(req.request.body).toMatchObject({ sectionId: 1, employeeId: 'S001EM002' });
    req.flush(env({ assignmentId: 8, employeeName: 'Bharat Rao' }));
    answer(LIST(ct(1, 10, 'S001EM002', 'Bharat Rao'), ct(2, 10, null, null, 'B')));
    expect(row(1).classTeacher).toBe('Bharat Rao');
  });

  it('choosing "Not assigned" removes the class teacher', () => {
    open();
    cmp()['onTeacherChange'](row(1), '');
    const req = http.expectOne(`${API}/api/ClassTeacher/unassign`);
    expect(req.request.body).toEqual({ academicYearId: 6, sectionId: 1 });
    req.flush(env({ assignmentId: 101 }));
    answer(LIST(ct(1, 10, null, null), ct(2, 10, null, null, 'B')));
    expect(el().textContent).toContain('2 active sections have no class teacher yet');
  });

  it('a teacher who already has a section: asks first, then assigns with the confirmation flag', async () => {
    open();
    const dialog = TestBed.inject(ConfirmDialogService);
    cmp()['onTeacherChange'](row(2), 'S001EM001');
    http.expectNone(`${API}/api/ClassTeacher/assign`);               // nothing is sent before the answer
    expect(dialog.state()?.message).toContain('Anita Verma is already the class teacher of Class 1 – A');
    expect(dialog.state()?.message).toContain('Also make them class teacher of this section, Class 1 – B?');
    dialog.resolve(true);
    await Promise.resolve();
    const req = http.expectOne(`${API}/api/ClassTeacher/assign`);
    expect(req.request.body).toEqual({ academicYearId: 6, classId: 10, sectionId: 2, employeeId: 'S001EM001', confirmMultipleSections: true });
    req.flush(env({ assignmentId: 9, employeeName: 'Anita Verma' }));
    answer(LIST(ct(1, 10, 'S001EM001', 'Anita Verma'), ct(2, 10, 'S001EM001', 'Anita Verma', 'B')));
    expect(row(2).classTeacher).toBe('Anita Verma');
    expect(row(1).classTeacher).toBe('Anita Verma');
  });

  it('cancelling that question sends nothing and puts the dropdown back', async () => {
    open();
    const before = cmp()['dropdownVersion']();
    cmp()['onTeacherChange'](row(2), 'S001EM001');
    TestBed.inject(ConfirmDialogService).resolve(false);
    await Promise.resolve();
    http.expectNone(`${API}/api/ClassTeacher/assign`);
    expect(cmp()['dropdownVersion']()).toBeGreaterThan(before);
    expect(cmp()['teacherSavingId']()).toBeNull();
    expect(row(2).classTeacherId).toBe('');
  });

  it('a failed save puts the dropdown back (it is re-created) and does not change the saved teacher', () => {
    open();
    const before = cmp()['dropdownVersion']();
    cmp()['onTeacherChange'](row(2), 'S001EM002');
    http.expectOne(`${API}/api/ClassTeacher/assign`).flush({ status: false, statusCode: 400, message: 'no', data: null }, { status: 400, statusText: 'Bad Request' });
    expect(cmp()['dropdownVersion']()).toBeGreaterThan(before);
    expect(row(2).classTeacherId).toBe('');
  });

  it('picking the teacher who is already assigned sends nothing', () => {
    open();
    cmp()['onTeacherChange'](row(1), 'S001EM001');
    http.expectNone(`${API}/api/ClassTeacher/assign`);
  });

  it('changing the academic year reloads that year\'s class teachers', () => {
    open();
    cmp()['yearControl'].setValue('5');
    const l = http.expectOne((r) => r.url === `${API}/api/ClassTeacher`);
    expect(l.request.params.get('academicYearId')).toBe('5');
    l.flush(env({ ...LIST(ct(1, 10, null, null), ct(2, 10, null, null, 'B')), academicYearId: 5 }));
    http.expectOne(`${API}/api/ClassTeacher/eligible-teachers`).flush(env(TEACHERS));
    http.expectOne((r) => r.url === `${API}/api/Sections` && r.params.get('academicYearId') === '5').flush(env(OFFERED));   // the sections that year offers
    fixture.detectChanges();
    expect(row(1).classTeacherId).toBe('');
    expect(el().textContent).toContain('2 active sections have no class teacher yet');
  });

  it('if the class teachers cannot be loaded the sections still list, with a retry', () => {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SectionListComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/Sections`).flush(env(SECTIONS));
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env(YEARS)));   // the header's viewing year and this page's own option list both ask
    TestBed.tick();
    http.expectOne((r) => r.url === `${API}/api/ClassTeacher`).flush({ status: false, statusCode: 500, message: 'x', data: null }, { status: 500, statusText: 'Server Error' });
    // (the teachers request travels with the list: when the list fails it is abandoned, not answered)
    http.match(`${API}/api/ClassTeacher/eligible-teachers`);
    http.expectOne((r) => r.url === `${API}/api/Sections` && r.params.get('academicYearId') === '6').flush(env(OFFERED));
    fixture.detectChanges();
    expect(cmp()['pageRows']().length).toBe(3);
    expect(el().textContent).toContain('Class teachers could not be loaded');
  });

  it('a non-current viewing year shows the class teachers read-only: a banner and a disabled dropdown; the current year is editable', () => {
    open();
    expect(el().querySelector('[data-readonly-year]')).toBeNull();
    TestBed.inject(YearContextService).select('5');
    TestBed.tick();
    const l = http.expectOne((r) => r.url === `${API}/api/ClassTeacher`);
    expect(l.request.params.get('academicYearId')).toBe('5');
    l.flush(env(LIST(ct(1, 10, null, null))));
    fixture.detectChanges();
    http.match(`${API}/api/ClassTeacher/eligible-teachers`).forEach((r) => r.flush(env(TEACHERS)));   // the teacher list is re-read with the year; only the read-only state matters here
    http.expectOne((r) => r.url === `${API}/api/Sections` && r.params.get('academicYearId') === '5').flush(env(OFFERED));
    fixture.detectChanges();
    expect(el().querySelector('[data-readonly-year]')?.textContent).toContain('read-only');
    expect(cmp()['readOnlyYear']()).toBe(true);
  });
});

describe('SectionListComponent: the viewed academic year', () => {
  let fixture: ComponentFixture<SectionListComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>;
  const YEARS2 = [
    { academicYearId: 5, yearName: '2025-26', isCurrent: false, isClosed: true, statusName: 'Active', startDate: '2025-04-01', endDate: '2026-03-31' },
    { academicYearId: 6, yearName: '2026-27', isCurrent: true, isClosed: false, statusName: 'Active', startDate: '2026-04-01', endDate: '2027-03-31' },
  ];

  function open(offered: unknown[], pick?: number) {
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
    seedSession({ user: makeUser({ schoolId: 'S', roles: ['School Admin'] }) });
    if (pick) sessionStorage.setItem('smss.viewingYear', String(pick));   // an explicit pick of a year, as the header's selector stores it
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SectionListComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/Sections`).flush(env(SECTIONS));
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env(YEARS2)));
    TestBed.tick();
    const year = pick ?? 6;
    http.expectOne((r) => r.url === `${API}/api/ClassTeacher` && r.params.get('academicYearId') === String(year)).flush(env(LIST()));
    http.expectOne(`${API}/api/ClassTeacher/eligible-teachers`).flush(env(TEACHERS));
    http.expectOne((r) => r.url === `${API}/api/Sections` && r.params.get('academicYearId') === String(year)).flush(env(offered));
    fixture.detectChanges();
  }
  afterEach(() => {
    http.verify();
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
  });

  it('lists only the sections the viewed year offers; "All sections of the school" shows the rest, with an In this year column', () => {
    open([sec(1, 10, 'Class 1', 'A')]);
    expect(cmp()['pageRows']().map((r: { sectionId: number }) => r.sectionId)).toEqual([1]);
    const toggle = el().querySelector<HTMLInputElement>('[data-toggle="all-sections"]')!;
    toggle.click();
    fixture.detectChanges();
    expect(cmp()['pageRows']().map((r: { sectionId: number }) => r.sectionId)).toEqual([1, 2, 3]);
    expect(cmp()['pageRows']().map((r: { offeredLabel: string }) => r.offeredLabel)).toEqual(['Yes', 'No', 'No']);
  });

  it('a year that offers nothing shows the empty state (with Copy) instead of an empty table', () => {
    open([]);
    const summary = http.expectOne(`${API}/api/AcademicYear/6/setup-summary`);
    summary.flush(env({
      academicYearId: 6, yearName: '2026-27', isCurrent: true, isClosed: false, counts: { classesOffered: 0, sectionsOffered: 0, subjectsMapped: 0, feeStructures: 0, classTeachers: 0, timetables: 0, schedulesAssigned: 0, reportSchemes: 0, events: 0 },
      previousYear: { academicYearId: 5, yearName: '2025-26' }, previousCounts: { classesOffered: 4, sectionsOffered: 9, subjectsMapped: 0, feeStructures: 0, classTeachers: 0, timetables: 0, schedulesAssigned: 0, reportSchemes: 0, events: 0 },
    }));
    fixture.detectChanges();
    expect(el().querySelector('[data-empty="title"]')!.textContent).toContain('Nothing set up in 2026-27 yet');
    expect(el().querySelector('[data-empty="previous"]')!.textContent).toContain('2025-26 has 9 sections');
    expect(el().querySelector('[data-action="copy"]')).not.toBeNull();
    expect(el().querySelector('[data-action="offer"]')).not.toBeNull();
  });

  it('Add Section sends the viewed year, and the class list offers only the classes offered in that year', () => {
    open([sec(1, 10, 'Class 1', 'A')]);
    (el().querySelector('app-page-header app-button button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const classes = http.expectOne((r) => r.url === `${API}/api/Classes`);
    expect(classes.request.params.get('academicYearId')).toBe('6');
    classes.flush(env([{ classId: 10, className: 'Class 1', statusName: 'Active' }]));
    fixture.detectChanges();
    const modal = el().querySelector('app-modal')!;
    const select = modal.querySelector('select') as HTMLSelectElement;
    select.value = '10'; select.dispatchEvent(new Event('change', { bubbles: true }));
    const name = modal.querySelector('input') as HTMLInputElement;
    name.value = 'C'; name.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    [...modal.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Create')!.click();
    const post = http.expectOne((r) => r.method === 'POST' && r.url === `${API}/api/Sections`);
    expect(post.request.body).toMatchObject({ classId: 10, sectionName: 'C', academicYearId: 6 });
    post.flush(env(sec(9, 10, 'Class 1', 'C'), 201));
    fixture.detectChanges();
    expect(cmp()['pageRows']().map((r: { sectionId: number }) => r.sectionId)).toContain(9);   // offered in the viewed year at once
  });

  it('in a closed year nothing can be added, and the page says why', () => {
    open([sec(1, 10, 'Class 1', 'A')], 5);
    expect(el().querySelector('[data-year="closed"]')!.textContent).toContain('2025-26 is closed');
    expect((el().querySelector('app-page-header app-button button') as HTMLButtonElement).disabled).toBe(true);
  });
});
