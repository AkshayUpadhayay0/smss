import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { FeeStructureBuilderComponent } from './fee-structure-builder.component';

const API = environment.apiUrl;
const env = <T>(data: T, statusCode = 200) => ({ status: true, statusCode, message: 'ok', data });

const YEARS = [{ academicYearId: 1, yearName: '2026-27', statusName: 'Active', startDate: '2026-04-01', endDate: '2027-03-31' }];
const CLASSES = [
  { classId: 10, className: 'Class 1', sequenceOrder: 1, statusName: 'Active' },
  { classId: 11, className: 'Class 2', sequenceOrder: 2, statusName: 'Active' },
];
const FEE_TYPES = [
  { feeTypeId: 100, feeTypeName: 'Tuition Fee', feeTypeCode: 'TUITION', isActive: true },
  { feeTypeId: 101, feeTypeName: 'Exam Fee', feeTypeCode: 'EXAM', isActive: true },
  { feeTypeId: 102, feeTypeName: 'Old Fee', feeTypeCode: 'OLD', isActive: false },
];
const FREQUENCIES = [
  { frequencyId: 1, frequencyName: 'One Time', frequencyCode: 'ONE_TIME' },
  { frequencyId: 2, frequencyName: 'Monthly', frequencyCode: 'MONTHLY' },
  { frequencyId: 5, frequencyName: 'Annual', frequencyCode: 'ANNUAL' },
];

describe('FeeStructureBuilderComponent', () => {
  let fixture: ComponentFixture<FeeStructureBuilderComponent>;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>; // protected members
  const el = () => fixture.nativeElement as HTMLElement;

  function create(feeStructureId?: string) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(FeeStructureBuilderComponent);
    if (feeStructureId) fixture.componentRef.setInput('feeStructureId', feeStructureId);
    fixture.detectChanges();

    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env(YEARS)));   // the page's own list and the app's viewing year both ask
    TestBed.tick();
    http.expectOne(`${API}/api/Classes`).flush(env(CLASSES));
    http.expectOne(`${API}/api/FeeType`).flush(env(FEE_TYPES));
    http.expectOne(`${API}/api/FeeStructure/frequencies`).flush(env(FREQUENCIES));
  }

  afterEach(() => {
    http.verify();
    clearSessions();
  });

  function fillLine(i: number, feeTypeId: string, frequencyId: string, amount: string, dueDay = '10') {
    const line = cmp()['lines'].at(i);
    line.patchValue({ feeTypeId, frequencyId });   // the frequency decides whether the due day is needed
    line.patchValue({ dueDay: line.controls.dueDay.enabled ? dueDay : '', amount });
    fixture.detectChanges();
  }

  it('starts with one empty fee head and nothing sent until it is valid', () => {
    create();
    expect(cmp()['lines'].length).toBe(1);
    cmp()['save']();
    http.expectNone(`${API}/api/FeeStructure`);
    expect(cmp()['form'].invalid).toBe(true);
  });

  it('"Add Fee Head" appends a row, and the last row cannot be removed', () => {
    create();
    cmp()['addLine']();
    expect(cmp()['lines'].length).toBe(2);
    cmp()['removeLine'](0);
    cmp()['removeLine'](0);
    expect(cmp()['lines'].length).toBe(1);
  });

  it('disables a fee type that another row already uses', () => {
    create();
    cmp()['addLine']();
    fillLine(0, '100', '2', '2500');
    const options: { value: string; disabled?: boolean }[][] = cmp()['feeTypeOptions']();
    expect(options[0].find((o) => o.value === '100')?.disabled).toBe(false); // its own pick stays selectable
    expect(options[1].find((o) => o.value === '100')?.disabled).toBe(true); // taken in row 1
    expect(options[1].find((o) => o.value === '101')?.disabled).toBe(false);
    expect(options[1].some((o) => o.value === '102')).toBe(false); // inactive fee types are not offered
  });

  it('shows subtotals per frequency, never one blended number', () => {
    create();
    cmp()['addLine']();
    cmp()['addLine']();
    fillLine(0, '100', '2', '2500');
    fillLine(1, '101', '2', '500.50');
    fillLine(2, '100', '5', '10000');
    expect(cmp()['totals']()).toEqual([
      { frequency: 'Monthly', amount: '₹3,000.50' },
      { frequency: 'Annual', amount: '₹10,000.00' },
    ]);
    expect(el().textContent).toContain('not added together');
  });

  it('suggests a structure name from the class and year until the user types one', () => {
    create();
    cmp()['form'].patchValue({ academicYearId: '1', classId: '10' });
    expect(cmp()['form'].controls.structureName.value).toBe('Class 1 Fees 2026-27');
  });

  it('saves header + all rows in ONE request and returns to the list', () => {
    create();
    cmp()['addLine']();
    cmp()['form'].patchValue({ academicYearId: '1', classId: '10', structureName: 'Class 1 Fees' });
    fillLine(0, '100', '2', '2500');
    fillLine(1, '101', '1', '800');
    cmp()['save']();

    const req = http.expectOne(`${API}/api/FeeStructure`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      academicYearId: 1,
      classId: 10,
      structureName: 'Class 1 Fees',
      details: [
        { feeTypeId: 100, frequencyId: 2, amount: 2500, dueDay: 10, effectiveFrom: '2026-04-01' },   // Monthly: due day sent; no students yet: the year start
        { feeTypeId: 101, frequencyId: 1, amount: 800, dueDay: null, effectiveFrom: '2026-04-01' },  // One Time: none
      ],
    });
    req.flush(env({ feeStructureId: 7 }, 201));
    expect(navigate).toHaveBeenCalledWith(['/fee-setup/fee-structures']);
  });

  it('due day: enabled and required for a Monthly row, off for One Time / Annual, 1-31 only', () => {
    create();
    cmp()['addLine']();
    const [monthly, oneTime] = [cmp()['lines'].at(0), cmp()['lines'].at(1)];
    monthly.patchValue({ frequencyId: '2' });
    oneTime.patchValue({ frequencyId: '1' });
    expect(monthly.controls.dueDay.enabled).toBe(true);
    expect(oneTime.controls.dueDay.disabled).toBe(true);

    monthly.patchValue({ dueDay: '' });
    expect(monthly.controls.dueDay.hasError('required')).toBe(true);
    monthly.patchValue({ dueDay: '32' });
    expect(monthly.controls.dueDay.invalid).toBe(true);
    monthly.patchValue({ dueDay: '0' });
    expect(monthly.controls.dueDay.invalid).toBe(true);
    monthly.patchValue({ dueDay: '31' });
    expect(monthly.controls.dueDay.valid).toBe(true);

    // switching to a single-charge frequency switches the due day off and forgets it
    monthly.patchValue({ frequencyId: '5' });
    expect(monthly.controls.dueDay.disabled).toBe(true);
    expect(monthly.controls.dueDay.value).toBe('');
  });

  it('a Monthly row without a due day blocks saving', () => {
    create();
    cmp()['form'].patchValue({ academicYearId: '1', classId: '10', structureName: 'X' });
    cmp()['lines'].at(0).patchValue({ feeTypeId: '100', frequencyId: '2', amount: '2500' });
    cmp()['save']();
    http.expectNone(`${API}/api/FeeStructure`);
    expect(cmp()['form'].invalid).toBe(true);
  });

  it('rejects a negative or 3-decimal amount before calling the API', () => {
    create();
    cmp()['form'].patchValue({ academicYearId: '1', classId: '10', structureName: 'X' });
    fillLine(0, '100', '2', '-5');
    cmp()['save']();
    expect(cmp()['form'].invalid).toBe(true);
    fillLine(0, '100', '2', '10.123');
    cmp()['save']();
    expect(cmp()['form'].invalid).toBe(true);
    http.expectNone(`${API}/api/FeeStructure`);
  });

  it('edit: loads the structure, locks year and class, and PUTs name + the full set of rows', () => {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(FeeStructureBuilderComponent);
    fixture.componentRef.setInput('feeStructureId', '7');
    fixture.detectChanges();
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env(YEARS)));
    TestBed.tick();
    http.expectOne(`${API}/api/Classes`).flush(env(CLASSES));
    http.expectOne(`${API}/api/FeeType`).flush(env(FEE_TYPES));
    http.expectOne(`${API}/api/FeeStructure/frequencies`).flush(env(FREQUENCIES));
    http.expectOne(`${API}/api/FeeStructure/7`).flush(
      env({
        feeStructureId: 7, academicYearId: 1, academicYearName: '2026-27', classId: 10, className: 'Class 1', structureName: 'Class 1 Fees', isActive: true, statusName: 'Active', lineCount: 1,
        details: [{ feeStructureDetailId: 1, feeTypeId: 100, feeTypeName: 'Tuition Fee', feeTypeCode: 'TUITION', frequencyId: 2, frequencyName: 'Monthly', amount: 2500, dueDay: 10, effectiveFrom: '2026-04-01', hasDues: false }],
      }),
    );
    fixture.detectChanges();

    expect(cmp()['form'].controls.academicYearId.disabled).toBe(true);
    expect(cmp()['form'].controls.classId.disabled).toBe(true);
    expect(cmp()['lines'].length).toBe(1);

    fillLine(0, '100', '2', '3000');
    cmp()['save']();
    const req = http.expectOne(`${API}/api/FeeStructure/7`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ structureName: 'Class 1 Fees', details: [{ feeTypeId: 100, frequencyId: 2, amount: 3000, dueDay: 10, effectiveFrom: '2026-04-01' }] });
    req.flush(env({ feeStructureId: 7 }));
  });

  function openEdit(opts: { hasAssignedStudents?: boolean; hasDues?: boolean } = {}) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(FeeStructureBuilderComponent);
    fixture.componentRef.setInput('feeStructureId', '7');
    fixture.detectChanges();
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env(YEARS)));
    TestBed.tick();
    http.expectOne(`${API}/api/Classes`).flush(env(CLASSES));
    http.expectOne(`${API}/api/FeeType`).flush(env(FEE_TYPES));
    http.expectOne(`${API}/api/FeeStructure/frequencies`).flush(env(FREQUENCIES));
    http.expectOne(`${API}/api/FeeStructure/7`).flush(
      env({
        feeStructureId: 7, academicYearId: 1, academicYearName: '2026-27', classId: 10, className: 'Class 1', structureName: 'Class 1 Fees', isActive: true, statusName: 'Active', lineCount: 1,
        hasAssignedStudents: opts.hasAssignedStudents ?? false,
        details: [{ feeStructureDetailId: 1, feeTypeId: 100, feeTypeName: 'Tuition Fee', feeTypeCode: 'TUITION', frequencyId: 2, frequencyName: 'Monthly', amount: 2500, dueDay: 10, effectiveFrom: '2026-06-01', hasDues: opts.hasDues ?? false }],
      }),
    );
    fixture.detectChanges();
  }

  it('a new line defaults to today when students already have the structure, to the year start otherwise', () => {
    openEdit({ hasAssignedStudents: true });
    cmp()['addLine']();
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const inYear = iso >= '2026-04-01' && iso <= '2027-03-31';
    expect(cmp()['lines'].at(1).controls.effectiveFrom.value).toBe(inYear ? iso : '2026-04-01');
    http.verify();
  });

  it('a date outside the academic year is refused before anything is sent', () => {
    create();
    cmp()['form'].patchValue({ academicYearId: '1', classId: '10', structureName: 'X' });
    fillLine(0, '100', '1', '800');
    cmp()['lines'].at(0).patchValue({ effectiveFrom: '2027-04-01' });
    expect(cmp()['lines'].at(0).controls.effectiveFrom.hasError('amount')).toBe(true);
    cmp()['lines'].at(0).patchValue({ effectiveFrom: '2026-03-31' });
    expect(cmp()['lines'].at(0).controls.effectiveFrom.hasError('amount')).toBe(true);
    cmp()['save']();
    http.expectNone(`${API}/api/FeeStructure`);
  });

  it('a line that already has dues cannot have its frequency changed', () => {
    openEdit({ hasDues: true });
    expect(cmp()['lines'].at(0).controls.frequencyId.disabled).toBe(true);
    expect(el().textContent).toContain("frequency can't be changed");
  });

  it('"Apply to earlier months" is offered for a saved line, and only on a clean form', () => {
    openEdit();
    const button = () => Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes('Apply to earlier months')) as HTMLButtonElement;
    expect(button()).toBeTruthy();
    expect(button().disabled).toBe(false);
    cmp()['lines'].at(0).controls.amount.markAsDirty();
    cmp()['form'].markAsDirty();
    fixture.detectChanges();
    expect(button().disabled).toBe(true);
    expect(el().textContent).toContain('Save your changes first');
  });

  it('moving a date later: the 409 asks first, then re-sends with the confirmation', async () => {
    openEdit();
    const confirm = vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(true);
    cmp()['lines'].at(0).patchValue({ effectiveFrom: '2026-09-01' });
    cmp()['save']();
    const first = http.expectOne(`${API}/api/FeeStructure/7`);
    expect(first.request.body.confirmDueRemoval).toBeUndefined();
    first.flush({ status: false, statusCode: 409, message: 'Confirm.', data: { confirmationRequired: true, duesCount: 3, totalAmount: 7500 } }, { status: 409, statusText: 'Conflict' });
    await Promise.resolve();
    await Promise.resolve();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0][0].message).toContain('3 unpaid due(s)');
    const second = http.expectOne(`${API}/api/FeeStructure/7`);
    expect(second.request.body.confirmDueRemoval).toBe(true);
    expect(second.request.body.details[0].effectiveFrom).toBe('2026-09-01');
    second.flush(env({ feeStructureId: 7 }));
    expect(navigate).toHaveBeenCalledWith(['/fee-setup/fee-structures']);
  });

  const REMOVAL_409 = {
    status: false, statusCode: 409, message: 'Removing Tuition Fee deletes 49 unpaid due(s).',
    data: {
      confirmationRequired: true, kind: 'LINE_REMOVAL', pastCount: 30, pastAmount: 54000, futureCount: 19, futureAmount: 34200, itemsDeactivated: 2, itemsRemoved: 10,
      lines: [{ feeTypeId: 100, feeTypeName: 'Tuition Fee', items: 12, itemsDeactivated: 2, itemsRemoved: 10, pastCount: 30, pastAmount: 54000, futureCount: 19, futureAmount: 34200, paidDuesKept: 2 }],
    },
  };

  function removeSavedLine() {
    cmp()['addLine']();
    fillLine(1, '101', '5', '500');     // an Annual fee replaces the Monthly one
    cmp()['removeLine'](0);
    fixture.detectChanges();
  }

  it('removing a fee line: the 409 shows the past / future numbers, and only a confirmed save re-sends with confirmLineRemoval', async () => {
    openEdit();
    const confirm = vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(true);
    removeSavedLine();
    cmp()['save']();
    const first = http.expectOne(`${API}/api/FeeStructure/7`);
    expect(first.request.body.confirmLineRemoval).toBeUndefined();
    expect(first.request.body.details).toHaveLength(1);
    first.flush(REMOVAL_409, { status: 409, statusText: 'Conflict' });
    await Promise.resolve();
    await Promise.resolve();

    expect(confirm).toHaveBeenCalledTimes(1);
    const asked = confirm.mock.calls[0][0];
    expect(asked.title).toContain('Remove this fee');
    expect(asked.message).toContain('Tuition Fee: 49 unpaid due(s) worth ₹88,200.00');
    expect(asked.message).toContain('30 past, ₹54,000.00');
    expect(asked.message).toContain('19 future, ₹34,200.00');
    expect(asked.message).toContain('2 student fee item(s) already have payments');
    expect(asked.message).toContain('Dues with a payment are never touched');

    const second = http.expectOne(`${API}/api/FeeStructure/7`);
    expect(second.request.body.confirmLineRemoval).toBe(true);
    expect(second.request.body.confirmDueRemoval).toBeUndefined();
    second.flush(env({ feeStructureId: 7 }));
    expect(navigate).toHaveBeenCalledWith(['/fee-setup/fee-structures']);
  });

  it('locked (disabled) fields never show an error after a save attempt', async () => {
    openEdit({ hasDues: true });
    vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(false);
    removeSavedLine();
    cmp()['save']();
    http.expectOne(`${API}/api/FeeStructure/7`).flush(REMOVAL_409, { status: 409, statusText: 'Conflict' });
    await Promise.resolve();
    fixture.detectChanges();
    expect(cmp()['error'](cmp()['form'].controls.academicYearId)).toBeUndefined();   // year and class are locked when editing
    expect(cmp()['error'](cmp()['form'].controls.classId)).toBeUndefined();
    expect(el().textContent).not.toContain('Invalid value');
  });

  it('declining the line-removal confirmation sends nothing more and keeps the page as it is', async () => {
    openEdit();
    vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(false);
    removeSavedLine();
    cmp()['save']();
    http.expectOne(`${API}/api/FeeStructure/7`).flush(REMOVAL_409, { status: 409, statusText: 'Conflict' });
    await Promise.resolve();
    await Promise.resolve();
    http.expectNone(`${API}/api/FeeStructure/7`);
    expect(navigate).not.toHaveBeenCalled();
    expect(cmp()['saving']()).toBe(false);
  });

  it('declining the confirmation sends nothing more', async () => {
    openEdit();
    vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(false);
    cmp()['lines'].at(0).patchValue({ effectiveFrom: '2026-09-01' });
    cmp()['save']();
    http.expectOne(`${API}/api/FeeStructure/7`).flush({ status: false, statusCode: 409, message: 'Confirm.', data: { confirmationRequired: true, duesCount: 1, totalAmount: 100 } }, { status: 409, statusText: 'Conflict' });
    await Promise.resolve();
    await Promise.resolve();
    http.expectNone(`${API}/api/FeeStructure/7`);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('FeeStructureBuilderComponent: the viewed academic year', () => {
  let fixture: ComponentFixture<FeeStructureBuilderComponent>;
  let http: HttpTestingController;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>;
  const el = () => fixture.nativeElement as HTMLElement;
  const YEARS2 = [
    { academicYearId: 5, yearName: '2025-26', isCurrent: false, isClosed: true, statusName: 'Active', startDate: '2025-04-01', endDate: '2026-03-31' },
    { academicYearId: 6, yearName: '2026-27', isCurrent: true, isClosed: false, statusName: 'Active', startDate: '2026-04-01', endDate: '2027-03-31' },
  ];

  function create(pick?: number) {
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
    seedSession({ user: makeUser({ schoolId: 'S', roles: ['School Admin'] }) });
    if (pick) sessionStorage.setItem('smss.viewingYear', String(pick));
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FeeStructureBuilderComponent);
    fixture.detectChanges();
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env(YEARS2)));
    TestBed.tick();
    http.expectOne(`${API}/api/Classes`).flush(env(CLASSES));
    http.expectOne(`${API}/api/FeeType`).flush(env(FEE_TYPES));
    http.expectOne(`${API}/api/FeeStructure/frequencies`).flush(env(FREQUENCIES));
    fixture.detectChanges();
  }
  afterEach(() => {
    http.verify();
    clearSessions();
    sessionStorage.removeItem('smss.viewingYear');
  });

  it('a new structure is for the viewed year, which can not be changed on the page', () => {
    create();
    expect(cmp()['form'].controls.academicYearId.disabled).toBe(true);
    expect(cmp()['form'].getRawValue().academicYearId).toBe('6');
    expect(el().querySelector('[data-year="viewing"]')).not.toBeNull();
  });

  it('a closed viewed year blocks saving', () => {
    create(5);
    expect(el().querySelector('[data-year="closed"]')).not.toBeNull();
    expect((el().querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
    cmp()['save']();
    http.expectNone(`${API}/api/FeeStructure`);
  });
});
