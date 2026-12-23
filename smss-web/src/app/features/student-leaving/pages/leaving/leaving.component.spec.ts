import { StudentPickerComponent } from '../../../../shared/components';
import { By } from '@angular/platform-browser';
import { PageHeaderComponent } from '../../../../shared/components';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { canAccess } from '../../../../core/config/route-roles';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { LeavingComponent } from './leaving.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const LEAVER = (id: string, over: Record<string, unknown> = {}) => ({ studentId: id, studentName: 'Stu ' + id, admissionNumber: 'A' + id, className: 'Class 5', sectionName: 'A', outcome: 'LEFT', leavingDate: '2026-11-20', reason: 'Moved', outstanding: 0, overridden: false, recordedBy: 'Admin', yearName: '2026-27', ...over });
const CHECK = (over: Record<string, unknown> = {}) => ({ studentId: 'S1', studentName: 'Stu 1', admissionNumber: 'A1', className: 'Class 5', sectionName: 'A', yearName: '2026-27', enrollmentDate: '2026-04-01', leavingDate: '2026-11-26', canRecord: true, blockers: [], outstanding: 0, dues: [], notYetDue: 0, requiresOverride: false, ...over });

describe('LeavingComponent', () => {
  let fixture: ComponentFixture<LeavingComponent>;
  let http: HttpTestingController;
  const root = () => fixture.nativeElement as HTMLElement;
  const q = <T extends Element>(sel: string) => root().querySelector(sel) as T | null;
  const type = (sel: string, value: string) => { const el = (root().querySelector(`${sel} input, ${sel} textarea`) ?? q<HTMLInputElement>(sel))! as HTMLInputElement; el.value = value; el.dispatchEvent(new Event('input')); fixture.detectChanges(); };
  const pick = (sel: string, id: string | null) => { fixture.debugElement.query(By.css(sel)).triggerEventHandler('selected', id); fixture.detectChanges(); };

  function open(list: unknown[] = [], roles: string[] = ['School Admin']) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', roles }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: ConfirmDialogService, useValue: { confirm: () => Promise.resolve(true) } }] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LeavingComponent);
    fixture.detectChanges();
    http.expectOne(`${API}/api/StudentLeaving/leavers`).flush(env(list));
    fixture.detectChanges();
  }
  afterEach(() => { http.verify(); clearSessions(); });

  it('lists the students who left with what, when, why and who recorded it, and filters by year', () => {
    open([LEAVER('S1'), LEAVER('S2', { outcome: 'TRANSFERRED_OUT', overridden: true, yearName: '2025-26' }), LEAVER('S3', { recordedBy: null })]);
    expect(q('[data-row="S1"]')?.textContent).toContain('Left');
    expect(q('[data-row="S2"]')?.textContent).toContain('Transferred out');
    expect(q('[data-row="S2"]')?.textContent).toContain('Dues overridden');
    expect(q('[data-row="S3"]')?.textContent).toContain('Promotion run');
    const sel = q<HTMLSelectElement>('[data-year] select')!; sel.value = '2025-26'; sel.dispatchEvent(new Event('change')); fixture.detectChanges();
    expect(q('[data-row="S1"]')).toBeNull();
    expect(q('[data-row="S2"]')).not.toBeNull();
  });

  it('says so when nobody has left', () => {
    open([]);
    expect(q('[data-empty]')).not.toBeNull();
  });

  it('checks a student, then records the leaving with the type, date and reason', async () => {
    open();
    pick('[data-student]', 'S1');
    type('[data-date]', '2026-11-20');
    q<HTMLButtonElement>('[data-check-btn] button')!.click();
    http.expectOne((r) => r.url === `${API}/api/StudentLeaving/check` && r.params.get('studentId') === 'S1' && r.params.get('leavingDate') === '2026-11-20').flush(env(CHECK()));
    fixture.detectChanges();
    const btn = () => q<HTMLButtonElement>('[data-record-btn] button')!;
    expect(btn().disabled).toBe(true);                                           // a reason is needed
    const sel = q<HTMLSelectElement>('[data-type] select')!; sel.value = 'TRANSFERRED_OUT'; sel.dispatchEvent(new Event('change')); fixture.detectChanges();
    type('[data-reason]', 'Family moved to another city');
    btn().click();
    await fixture.whenStable();
    const rec = http.expectOne(`${API}/api/StudentLeaving/record`);
    expect(rec.request.body).toEqual({ studentId: 'S1', type: 'TRANSFERRED_OUT', leavingDate: '2026-11-20', reason: 'Family moved to another city', confirm: true });
    rec.flush(env({ studentId: 'S1', studentName: 'Stu 1', outcome: 'TRANSFERRED_OUT', leavingDate: '2026-11-20', outstanding: 0, overrideApplied: false }));
    http.expectOne(`${API}/api/StudentLeaving/leavers`).flush(env([LEAVER('S1', { outcome: 'TRANSFERRED_OUT' })]));
  });

  it('unpaid dues need the override ticked and a reason of ten characters, which is sent', async () => {
    open();
    pick('[data-student]', 'S1');
    q<HTMLButtonElement>('[data-check-btn] button')!.click();
    http.expectOne((r) => r.url === `${API}/api/StudentLeaving/check`).flush(env(CHECK({ requiresOverride: true, outstanding: 4000, dues: [{ feeDueId: 1, feeType: 'Tuition', dueDate: '2026-10-01', amountDue: 4000, amountPaid: 0, outstanding: 4000 }] })));
    fixture.detectChanges();
    expect(q('[data-dues]')?.textContent).toContain('4,000');
    type('[data-reason]', 'Moved away');
    const btn = () => q<HTMLButtonElement>('[data-record-btn] button')!;
    expect(btn().disabled).toBe(true);
    const box = q<HTMLInputElement>('[data-override]')!; box.checked = true; box.dispatchEvent(new Event('change')); fixture.detectChanges();
    type('[data-override-reason]', 'short');
    expect(btn().disabled).toBe(true);
    type('[data-override-reason]', 'Parent will pay in December');
    expect(btn().disabled).toBe(false);
    btn().click();
    await fixture.whenStable();
    const rec = http.expectOne(`${API}/api/StudentLeaving/record`);
    expect(rec.request.body).toMatchObject({ overrideDues: true, overrideReason: 'Parent will pay in December', confirm: true });
    rec.flush(env({ studentId: 'S1', studentName: 'Stu 1', outcome: 'LEFT', leavingDate: '2026-11-26', outstanding: 4000, overrideApplied: true }));
    http.expectOne(`${API}/api/StudentLeaving/leavers`).flush(env([]));
  });

  it('a student who cannot be recorded shows the server reason and no record button', () => {
    open();
    pick('[data-student]', 'S1');
    q<HTMLButtonElement>('[data-check-btn] button')!.click();
    http.expectOne((r) => r.url === `${API}/api/StudentLeaving/check`).flush(env(CHECK({ canRecord: false, blockers: ['Stu 1 has already been recorded as left.'] })));
    fixture.detectChanges();
    expect(q('[data-blockers]')?.textContent).toContain('already been recorded');
    expect(q('[data-record-btn]')).toBeNull();
  });

  it('a correction asks for ten characters, posts them, and shows why a refused one is refused', async () => {
    open();
    pick('[data-fix-student]', 'S1');
    q<HTMLButtonElement>('[data-fix-check-btn] button')!.click();
    http.expectOne((r) => r.url === `${API}/api/StudentLeaving/correction/check`).flush(env({ studentId: 'S1', studentName: 'Stu 1', yearName: '2026-27', outcome: 'LEFT', leavingDate: '2026-11-20', canCorrect: true, blockers: [] }));
    fixture.detectChanges();
    const btn = () => q<HTMLButtonElement>('[data-correct-btn] button')!;
    expect(btn().disabled).toBe(true);
    type('[data-fix-reason]', 'Recorded by mistake');
    btn().click();
    await fixture.whenStable();
    const fix = http.expectOne(`${API}/api/StudentLeaving/correction`);
    expect(fix.request.body).toEqual({ studentId: 'S1', reason: 'Recorded by mistake', confirm: true });
    fix.flush(env({ studentId: 'S1', studentName: 'Stu 1', yearName: '2026-27', outcome: 'LEFT', leavingDate: null, canCorrect: true, blockers: [] }));
    http.expectOne(`${API}/api/StudentLeaving/leavers`).flush(env([]));
    // a refused one
    pick('[data-fix-student]', 'S2');
    q<HTMLButtonElement>('[data-fix-check-btn] button')!.click();
    http.expectOne((r) => r.url === `${API}/api/StudentLeaving/correction/check`).flush(env({ studentId: 'S2', studentName: 'Stu 2', yearName: '2026-27', outcome: 'LEFT', leavingDate: null, canCorrect: false, blockers: ['A transfer certificate has been issued for this student: void it first.'] }));
    fixture.detectChanges();
    expect(q('[data-fix-blockers]')?.textContent).toContain('transfer certificate');
    expect(q('[data-correct-btn]')).toBeNull();
  });

  it('School Admin, Principal and Admission Staff open Student Leaving; Change Section is the same three roles', () => {
    for (const r of ['School Admin', 'Principal', 'Admission Staff']) expect(canAccess('/student-leaving', [r])).toBe(true);
    for (const r of ['Teacher', 'Accountant', 'Student', 'Guardian', 'Super Admin', 'Store Keeper']) expect(canAccess('/student-leaving', [r])).toBe(false);
    for (const path of ['/section-change']) {
      expect(canAccess(path, ['School Admin'])).toBe(true);
      expect(canAccess(path, ['Principal'])).toBe(true);
      expect(canAccess(path, ['Admission Staff'])).toBe(true);
      for (const r of ['Teacher', 'Accountant', 'Student', 'Guardian', 'Super Admin', 'Store Keeper']) expect(canAccess(path, [r])).toBe(false);
    }
  });

  describe('Admission Staff', () => {
    it('can check and record a student who owes nothing', async () => {
      open([], ['Admission Staff']);
      pick('[data-student]', 'S1');
      q<HTMLButtonElement>('[data-check-btn] button')!.click();
      http.expectOne((r) => r.url === `${API}/api/StudentLeaving/check`).flush(env(CHECK()));
      fixture.detectChanges();
      expect(q('[data-dues-locked]')).toBeNull();
      expect(q('[data-override]')).toBeNull();
      type('[data-reason]', 'Family moved away');
      expect(q<HTMLButtonElement>('[data-record-btn] button')?.disabled).toBe(false);
    });

    it('cannot record over unpaid dues: no override box, a plain explanation, and the record button stays off', () => {
      open([], ['Admission Staff']);
      pick('[data-student]', 'S1');
      q<HTMLButtonElement>('[data-check-btn] button')!.click();
      http.expectOne((r) => r.url === `${API}/api/StudentLeaving/check`).flush(env(CHECK({ requiresOverride: true, outstanding: 4000 })));
      fixture.detectChanges();
      expect(q('[data-dues-locked]')?.textContent).toContain('Only a School Admin or a Principal');
      expect(q('[data-override]')).toBeNull();
      type('[data-reason]', 'Family moved away');
      expect(q<HTMLButtonElement>('[data-record-btn] button')?.disabled).toBe(true);
    });

    it('is not offered the Transfer Certificates button (that page is School Admin / Principal only)', () => {
      open([], ['Admission Staff']);
      expect(root().querySelector('a[href="/transfer-certificates"]')).toBeNull();
    });
  });

  describe('polish', () => {
    const headerIcon = () => (fixture.debugElement.query(By.directive(PageHeaderComponent)).componentInstance as PageHeaderComponent).icon();

    it('has its own header icon, shared controls and the standard spacing between the cards', () => {
      open();
      expect(headerIcon()).toBe('log-out');
      expect(root().querySelector('.page-stack')).not.toBeNull();
      expect(root().querySelectorAll('.page-stack > app-card').length).toBe(3);
      for (const sel of ['[data-date]', '[data-year]']) expect(root().querySelector(`app-input${sel}, app-select${sel}`), sel).not.toBeNull();
      expect(root().querySelector('app-student-picker[data-student]')).not.toBeNull();
      expect(root().querySelector('app-student-picker[data-fix-student]')).not.toBeNull();
    });

    it('prefills the leaving date with today, still editable, and sends it', async () => {
      open();
      await fixture.whenStable();   // ngModel writes its value after the first pass
      fixture.detectChanges();
      const d = new Date();
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      expect((q('[data-date] input') as HTMLInputElement).value).toBe(today);
      pick('[data-student]', 'S1');
      q<HTMLButtonElement>('[data-check-btn] button')!.click();
      http.expectOne((r) => r.url === `${API}/api/StudentLeaving/check` && r.params.get('leavingDate') === today).flush(env(CHECK()));
      type('[data-date]', '2026-11-01');
      expect((q('[data-date] input') as HTMLInputElement).value).toBe('2026-11-01');
    });

    it('says what is missing next to each disabled button', () => {
      open();
      expect(q('[data-check-hint]')?.textContent).toContain('Choose a student');
      expect(q('[data-fix-check-hint]')?.textContent).toContain('Choose a student');
      pick('[data-student]', 'S1');
      expect(q('[data-check-hint]')).toBeNull();                              // the hint goes away when it no longer applies
      q<HTMLButtonElement>('[data-check-btn] button')!.click();
      http.expectOne((r) => r.url === `${API}/api/StudentLeaving/check`).flush(env(CHECK()));
      fixture.detectChanges();
      expect(q('[data-record-hint]')?.textContent).toContain('reason for leaving');
      type('[data-reason]', 'Moved');
      expect(q('[data-record-hint]')).toBeNull();
    });

    it('uses the shared empty state', () => {
      open([]);
      expect(q('app-empty-state[data-empty]')?.textContent).toContain('Nobody has been recorded as left');
    });

    it('every field has a visible label tied to its control', () => {
      open();
      for (const sel of ['[data-student]', '[data-date]', '[data-fix-student]', '[data-year]']) {
        const c = q<HTMLElement>(`${sel} input, ${sel} select`)!;
        expect(q(`${sel} label[for="${c.id}"]`), sel).not.toBeNull();
      }
    });
  });

  describe('student picker', () => {
    const picker = (sel: string) => fixture.debugElement.query(By.css(sel)).componentInstance as StudentPickerComponent;

    it('uses the picker with the right scope: LIVE to record a leaving, LEFT to correct one', () => {
      open();
      expect(picker('[data-student]').scope()).toBe('LIVE');
      expect(picker('[data-fix-student]').scope()).toBe('LEFT');
      expect(q('input[data-student]')).toBeNull();                              // no typed id box any more
    });

    it('the picked id is exactly what is sent to the check, and clearing the pick disables Check again', () => {
      open();
      pick('[data-student]', 'GHS001ST007');
      expect(q<HTMLButtonElement>('[data-check-btn] button')!.disabled).toBe(false);
      q<HTMLButtonElement>('[data-check-btn] button')!.click();
      http.expectOne((r) => r.url === `${API}/api/StudentLeaving/check` && r.params.get('studentId') === 'GHS001ST007').flush(env(CHECK()));
      fixture.detectChanges();
      pick('[data-student]', null);
      expect(q<HTMLButtonElement>('[data-check-btn] button')!.disabled).toBe(true);
      expect(q('[data-check]')).toBeNull();                                      // the old check result goes with the student
    });

    it('the correction check sends the picked id', () => {
      open();
      pick('[data-fix-student]', 'GHS001ST009');
      q<HTMLButtonElement>('[data-fix-check-btn] button')!.click();
      http.expectOne((r) => r.url === `${API}/api/StudentLeaving/correction/check` && r.params.get('studentId') === 'GHS001ST009').flush(env({ studentId: 'GHS001ST009', studentName: 'X', canCorrect: false, blockers: ['later enrolment'] }));
    });
  });

  it('lays the picker and the Check button out on one row, with the hint under the row and a gap below the card hint', () => {
    open();
    const row = root().querySelector('.field-row.top')!;
    expect(row.classList.contains('top')).toBe(true);                              // one line at desktop width (it wraps only on a phone)
    expect(row.querySelector('app-student-picker')).not.toBeNull();
    expect(row.querySelector('app-button')).not.toBeNull();
    const hint = root().querySelector('[data-check-hint]')!;
    expect(row.contains(hint)).toBe(false);                                        // not beside a button that could wrap
    expect(hint.previousElementSibling).toBe(row);                                 // directly under the row
    expect(hint.classList.contains('under')).toBe(true);
    expect(row.previousElementSibling?.classList.contains('form-hint') || row.previousElementSibling?.tagName === 'P').toBe(true);   // the card hint sits above the row (the shared gap rule spaces them)
  });
});
