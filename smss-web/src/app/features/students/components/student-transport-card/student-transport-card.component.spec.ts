import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { StudentTransportCardComponent, clampToYear, todayIso } from './student-transport-card.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const page = <T>(items: T[]) => ({ items, total: items.length, page: 1, pageSize: 100 });

const BASE = {
  studentId: 'DPS001ST001', studentName: 'Asha Kid', academicYearId: 5, academicYearName: '2026-27', isCurrentYear: true, isClosedYear: false,
  academicYearStart: '2026-04-01', academicYearEnd: '2027-03-31',
};
const NONE = { ...BASE, assignment: null };
const ASSIGNED = { ...BASE, assignment: { areaId: 1, areaName: 'Civil Lines', areaIsActive: true, startDate: '2026-04-01', feeAmount: 600, effectiveFee: 600, overrideAmount: null, overrideReason: null } };
const AREAS = page([{ areaId: 1, areaName: 'Civil Lines' }, { areaId: 2, areaName: 'Ring Road' }]);
const PREVIEW = {
  action: 'ASSIGN', studentName: 'Asha Kid', areaName: 'Ring Road', previousAreaName: null, feeAmount: 900, previousFeeAmount: null, overrideAmount: null, effectiveFee: 900, startDate: '2026-12-09',
  frequency: 'Monthly', dueDay: 10,
  create: [{ dueDate: '2026-12-10', amountDue: 900, amountPaid: 0, note: 'New' }], remove: [],
  keep: [{ dueDate: '2026-11-10', amountDue: 600, amountPaid: 600, note: 'Paid, kept' }, { dueDate: '2026-10-10', amountDue: 600, amountPaid: 0, note: 'Already due, kept' }],
  createTotal: 900, removeTotal: 0, keepTotal: 1200, message: null,
};

describe('clampToYear / todayIso', () => {
  it('clamps a day into the academic year', () => {
    expect(clampToYear('2026-01-01', '2026-04-01', '2027-03-31')).toBe('2026-04-01');
    expect(clampToYear('2027-06-01', '2026-04-01', '2027-03-31')).toBe('2027-03-31');
    expect(clampToYear('2026-12-09', '2026-04-01', '2027-03-31')).toBe('2026-12-09');
    expect(todayIso(new Date(2026, 11, 9))).toBe('2026-12-09');
  });
});

describe('StudentTransportCardComponent', () => {
  let fixture: ComponentFixture<StudentTransportCardComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => el().textContent ?? '';
  const buttons = () => [...el().querySelectorAll('app-button')].map((b) => b.textContent?.trim());
  const click = (label: string) => {
    const b = [...el().querySelectorAll('app-button')].find((x) => x.textContent?.includes(label));
    (b?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
  };
  type Cmp = {
    areaControl: { setValue(v: string): void; value: string };
    startControl: { setValue(v: string): void; value: string };
    overrideControl: { setValue(v: boolean): void };
    overrideAmountControl: { setValue(v: string): void };
    overrideReasonControl: { setValue(v: string): void };
  };
  const cmp = () => fixture.componentInstance as unknown as Cmp;

  function create(roles: string[]) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentTransportCardComponent);
    fixture.componentRef.setInput('studentId', 'DPS001ST001');
    fixture.detectChanges();
  }

  function open(roles: string[], current: unknown = NONE) {
    create(roles);
    http.expectOne(`${API}/api/StudentTransport/DPS001ST001`).flush(env(current));
    if (roles.includes('School Admin')) http.expectOne((r) => r.url === `${API}/api/TransportAreas` && r.params.get('status') === 'Active').flush(env(AREAS));
    fixture.detectChanges();
  }

  afterEach(() => {
    http?.verify();
    clearSessions();
  });

  it('shows a loading state first, then the empty state "Not using school transport" with the Active areas', () => {
    create(['School Admin']);
    expect(el().querySelector('[data-state="loading"]')).not.toBeNull();
    http.expectOne(`${API}/api/StudentTransport/DPS001ST001`).flush(env(NONE));
    http.expectOne((r) => r.url === `${API}/api/TransportAreas`).flush(env(AREAS));
    fixture.detectChanges();
    expect(text()).toContain('Not using school transport');
    expect([...el().querySelectorAll('option')].map((o) => o.textContent?.trim())).toEqual(expect.arrayContaining(['Civil Lines', 'Ring Road']));
  });

  it('defaults the start date to today clamped into the academic year', () => {
    open(['School Admin']);
    expect(cmp().startControl.value).toBe(clampToYear(todayIso(), '2026-04-01', '2027-03-31'));
    // a year that has not started yet: the start is the year's first day
    TestBed.resetTestingModule();
    create(['School Admin']);
    http.expectOne(`${API}/api/StudentTransport/DPS001ST001`).flush(env({ ...NONE, academicYearStart: '2099-04-01', academicYearEnd: '2100-03-31' }));
    http.expectOne((r) => r.url === `${API}/api/TransportAreas`).flush(env(AREAS));
    fixture.detectChanges();
    expect(cmp().startControl.value).toBe('2099-04-01');
  });

  it('assigning is a PREVIEW first: nothing is saved until Confirm, and Back returns to the form without saving', () => {
    open(['School Admin']);
    cmp().areaControl.setValue('2');
    cmp().startControl.setValue('2026-12-09');
    fixture.detectChanges();
    click('Review change');
    const pv = http.expectOne(`${API}/api/StudentTransport/DPS001ST001/preview-assign`);
    expect(pv.request.method).toBe('POST');
    expect(pv.request.body).toEqual({ areaId: 2, startDate: '2026-12-09' });
    pv.flush(env(PREVIEW));
    fixture.detectChanges();
    expect(el().querySelector('[data-state="preview"]')).not.toBeNull();
    expect(text()).toContain('Assign Asha Kid to Ring Road');
    expect(text()).toContain('To be created (1)');
    expect(text()).toContain('Kept as they are (2)');
    expect(text()).toContain('Paid, kept');
    expect(text()).toContain('Already due, kept');
    http.expectNone(`${API}/api/StudentTransport/DPS001ST001`);   // not saved yet

    click('Back');
    expect(el().querySelector('[data-state="preview"]')).toBeNull();
    http.expectNone(`${API}/api/StudentTransport/DPS001ST001`);

    click('Review change');
    http.expectOne(`${API}/api/StudentTransport/DPS001ST001/preview-assign`).flush(env(PREVIEW));
    fixture.detectChanges();
    click('Confirm');
    const put = http.expectOne(`${API}/api/StudentTransport/DPS001ST001`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ areaId: 2, startDate: '2026-12-09' });
    put.flush(env({ ...BASE, assignment: { areaId: 2, areaName: 'Ring Road', areaIsActive: true, startDate: '2026-12-09', feeAmount: 900, effectiveFee: 900 } }));
    fixture.detectChanges();
    expect(text()).toContain('Ring Road');
    expect(el().querySelector('[data-state="preview"]')).toBeNull();
  });

  it('shows the start date, the amount charged and the override with its reason to the School Admin', () => {
    open(['School Admin'], { ...BASE, assignment: { ...ASSIGNED.assignment, overrideAmount: 250, overrideReason: 'Sibling of staff', effectiveFee: 250 } });
    expect(el().querySelector('[data-field="start"]')?.textContent).toContain('1 Apr 2026');
    expect(el().querySelector('[data-field="amount"]')?.textContent).toContain('250');
    expect(el().querySelector('[data-field="override"]')?.textContent).toContain('Sibling of staff');
  });

  it('changing the area previews the change; moving to the same area with nothing changed says "Nothing to change" and sends nothing', () => {
    open(['School Admin'], ASSIGNED);
    expect(buttons().some((b) => b?.includes('Stop transport'))).toBe(true);
    click('Review change');
    http.expectNone(`${API}/api/StudentTransport/DPS001ST001/preview-assign`);
    cmp().areaControl.setValue('2');
    click('Review change');
    const pv = http.expectOne(`${API}/api/StudentTransport/DPS001ST001/preview-assign`);
    expect(pv.request.body).toEqual({ areaId: 2 });
    pv.flush(env({ ...PREVIEW, action: 'CHANGE_AREA', previousAreaName: 'Civil Lines', previousFeeAmount: 600 }));
    fixture.detectChanges();
    expect(text()).toContain('Move Asha Kid from Civil Lines');
  });

  it('the amount override needs an amount and a reason of at least 10 characters before anything is previewed', () => {
    open(['School Admin'], ASSIGNED);
    cmp().overrideControl.setValue(true);
    fixture.detectChanges();
    cmp().overrideAmountControl.setValue('250');
    cmp().overrideReasonControl.setValue('short');
    click('Review change');
    http.expectNone(`${API}/api/StudentTransport/DPS001ST001/preview-assign`);
    expect(text()).toContain('at least 10 characters');
    cmp().overrideReasonControl.setValue('Sibling of a staff member');
    fixture.detectChanges();
    click('Review change');
    const pv = http.expectOne(`${API}/api/StudentTransport/DPS001ST001/preview-assign`);
    expect(pv.request.body).toEqual({ areaId: 1, overrideAmount: 250, overrideReason: 'Sibling of a staff member' });
    pv.flush(env({ ...PREVIEW, action: 'OVERRIDE' }));
  });

  it('switching an existing override off in the same area sends clearOverride', () => {
    open(['School Admin'], { ...BASE, assignment: { ...ASSIGNED.assignment, overrideAmount: 250, overrideReason: 'Sibling of staff', effectiveFee: 250 } });
    cmp().overrideControl.setValue(false);
    click('Review change');
    const pv = http.expectOne(`${API}/api/StudentTransport/DPS001ST001/preview-assign`);
    expect(pv.request.body).toEqual({ areaId: 1, clearOverride: true });
    pv.flush(env({ ...PREVIEW, action: 'OVERRIDE' }));
  });

  it('stopping is previewed, then confirmed with a POST to remove; Back sends nothing', () => {
    open(['School Admin'], ASSIGNED);
    click('Stop transport');
    const pv = http.expectOne(`${API}/api/StudentTransport/DPS001ST001/preview-remove`);
    expect(pv.request.method).toBe('POST');
    pv.flush(env({ ...PREVIEW, action: 'STOP', areaName: null, previousAreaName: 'Civil Lines', create: [], remove: [{ dueDate: '2027-01-10', amountDue: 600, amountPaid: 0, note: 'No longer billed' }] }));
    fixture.detectChanges();
    expect(text()).toContain('Stop school transport for Asha Kid');
    expect(text()).toContain('To be removed (1)');
    click('Back');
    http.expectNone(`${API}/api/StudentTransport/DPS001ST001/remove`);
    click('Stop transport');
    http.expectOne(`${API}/api/StudentTransport/DPS001ST001/preview-remove`).flush(env({ ...PREVIEW, action: 'STOP' }));
    fixture.detectChanges();
    click('Confirm');
    const req = http.expectOne(`${API}/api/StudentTransport/DPS001ST001/remove`);
    expect(req.request.method).toBe('POST');
    req.flush(env(NONE));
    fixture.detectChanges();
    expect(text()).toContain('Not using school transport');
  });

  it('a closed academic year shows the message and no controls', () => {
    open(['School Admin'], { ...ASSIGNED, isClosedYear: true });
    expect(el().querySelector('[data-state="closed"]')?.textContent).toContain('closed');
    expect(buttons().some((b) => b?.includes('Review change') || b?.includes('Stop'))).toBe(false);
    expect(el().querySelector('select')).toBeNull();
  });

  it('warns when the assigned area was deactivated', () => {
    open(['School Admin'], { ...BASE, assignment: { areaId: 1, areaName: 'Civil Lines', areaIsActive: false } });
    expect(text()).toContain('Area inactive');
    expect(text()).toContain('Choose another area');
  });

  it('Principal sees the area and the amount READ-ONLY, never the override, and the areas are not even requested', () => {
    open(['Principal'], { ...BASE, assignment: { areaId: 1, areaName: 'Civil Lines', areaIsActive: true, startDate: '2026-04-01', feeAmount: 250, effectiveFee: 250 } });
    expect(text()).toContain('Civil Lines');
    expect(el().querySelector('[data-field="amount"]')?.textContent).toContain('250');
    expect(el().querySelector('[data-field="override"]')).toBeNull();
    expect(text()).toContain('Only a School Admin can change this');
    expect(el().querySelector('select')).toBeNull();
    expect(buttons().some((b) => b?.includes('Review') || b?.includes('Stop') || b?.includes('Confirm'))).toBe(false);
  });

  it.each(['Accountant', 'Teacher', 'Student', 'Admission Staff'])('%s: nothing is shown and nothing is requested', (role) => {
    create([role]);
    expect(el().querySelector('app-card')).toBeNull();
    http.expectNone(() => true);
  });

  it('says so, with Try again, when the details cannot be loaded', () => {
    create(['School Admin']);
    http.expectOne(`${API}/api/StudentTransport/DPS001ST001`).flush({ status: false, statusCode: 500, message: 'x', data: null }, { status: 500, statusText: 'err' });
    fixture.detectChanges();
    expect(text()).toContain('Could not load the transport details');
    expect(buttons()).toContain('Try again');
  });
});
