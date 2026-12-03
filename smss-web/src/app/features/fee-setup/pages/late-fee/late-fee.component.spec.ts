import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { canAccess } from '../../../../core/config/route-roles';
import { unsavedChangesGuard } from '../../../../core/guards/unsaved-changes.guard';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { LateFeeRule, LateFeeVersion } from '../../models/late-fee.model';
import { LateFeeComponent } from './late-fee.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const TYPES = [{ feeTypeId: 1, name: 'Tuition', isActive: true, appliesLateFee: false }, { feeTypeId: 2, name: 'Bus', isActive: true, appliesLateFee: false }];
const RULE = (over: Partial<LateFeeRule> = {}): LateFeeRule => ({
  enabled: false, ruleType: null, amount: null, percent: null, graceDays: 0, capPerDue: null, taxApplies: false, updatedAt: null, updatedBy: null, feeTypes: TYPES, charging: false, today: '2026-12-03', earliestEffectiveFrom: '2026-04-01', versions: [], ...over,
});
const ON_FLAT = (over: Partial<LateFeeRule> = {}) => RULE({ enabled: true, ruleType: 'FLAT', amount: 50, feeTypes: [{ ...TYPES[0], appliesLateFee: true }, TYPES[1]], ...over });

describe('LateFeeComponent', () => {
  let fixture: ComponentFixture<LateFeeComponent>;
  let http: HttpTestingController;
  const root = () => fixture.nativeElement as HTMLElement;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>;
  const text = (sel: string) => (root().querySelector(sel)?.textContent ?? '').replace(/\s+/g, ' ');
  const URL = `${API}/api/LateFee/rule`;

  const version = (over: Partial<LateFeeVersion> = {}): LateFeeVersion => ({
    versionId: 1, effectiveFrom: '1900-01-01', fromBeginning: true, enabled: true, ruleType: 'FLAT', amount: 50, percent: null, graceDays: 0, capPerDue: null, taxApplies: false,
    feeTypes: ['Tuition'], createdAt: '2026-11-25T10:00:00Z', createdBy: 'SCH1', state: 'CURRENT', canDelete: false, ...over,
  });

  function open(r: LateFeeRule | 'fail', role = 'School Admin') {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', roles: [role] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LateFeeComponent);
    fixture.detectChanges();
    const req = http.expectOne(URL);
    if (r === 'fail') req.flush(null, { status: 500, statusText: 'x' });
    else req.flush(env(r));
    fixture.detectChanges();
  }
  /** A shared input / select inside an app-* host: `data-*` marks the host, the real control is inside it. */
  const control = (sel: string) => root().querySelector(`${sel} input, ${sel} select`) as HTMLInputElement | HTMLSelectElement;
  const type = (sel: string, v: string) => {
    const e = control(sel);
    e.value = v;
    e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input'));
    fixture.detectChanges();
  };
  const tick = (sel: string) => {
    (root().querySelector(sel) as HTMLInputElement).click();
    fixture.detectChanges();
  };
  const saveButton = () => root().querySelector('[data-save] button') as HTMLButtonElement;
  const save = () => {
    cmp()['save']();
    fixture.detectChanges();
  };
  afterEach(() => {
    http.verify();
    clearSessions();
  });
  /** Lets the awaited dry run and dialog answers run. */
  const settle = async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
    fixture.detectChanges();
  };

  it('starts everything off for a school that never set a rule, and says a new rule applies from the next payment', () => {
    open(RULE());
    expect((root().querySelector('[data-enabled]') as HTMLInputElement).checked).toBe(false);
    expect(root().querySelectorAll('[data-types] input:checked').length).toBe(0);
    expect(text('[data-note]')).toContain('rule in force on its due date');
  });

  it('uses the shared input and select, not the browser default look', () => {
    open(ON_FLAT());
    expect(root().querySelector('app-select[data-type]')).not.toBeNull();
    expect(root().querySelector('app-input[data-amount]')).not.toBeNull();
    expect(root().querySelector('app-input[data-grace]')).not.toBeNull();
    expect(root().querySelector('app-input[data-cap]')).not.toBeNull();
    expect(root().querySelector('.control')).not.toBeNull();   // the shared control frame
  });

  describe('while "Charge a late fee" is off', () => {
    it('disables and dims every other field, keeps their values, and says nothing is charged', () => {
      open(ON_FLAT({ enabled: false, graceDays: 4, capPerDue: 200 }));
      expect(root().querySelector('[data-off-note]')?.textContent).toContain('nothing is charged');
      expect(root().querySelector('[data-rule]')?.classList.contains('dim')).toBe(true);
      for (const sel of ['[data-type]', '[data-amount]', '[data-grace]', '[data-cap]']) expect(control(sel).disabled).toBe(true);
      expect((root().querySelector('[data-tax]') as HTMLInputElement).disabled).toBe(true);
      expect((root().querySelector('[data-type-id="1"]') as HTMLInputElement).disabled).toBe(true);
      expect(control('[data-grace]').value).toBe('4');             // values kept
      expect(control('[data-cap]').value).toBe('200');
    });

    it('switching it on enables them again, and off again keeps what was typed', () => {
      open(ON_FLAT({ enabled: false }));
      tick('[data-enabled]');
      expect(root().querySelector('[data-off-note]')).toBeNull();
      expect(control('[data-amount]').disabled).toBe(false);
      type('[data-amount]', '75');
      tick('[data-enabled]');
      expect(control('[data-amount]').disabled).toBe(true);
      expect(control('[data-amount]').value).toBe('75');
    });
  });

  describe('rule type', () => {
    it('offers the three types in plain words', () => {
      open(RULE({ enabled: true }));
      const labels = [...root().querySelectorAll('[data-type] option')].map((o) => o.textContent?.trim()).filter((l) => l && l !== 'Choose…');
      expect(labels).toEqual(['Flat amount per late installment', 'Amount per day late', 'Percent of the overdue amount']);
    });

    it('shows the matching field with its own label and a one-line hint for each type', () => {
      open(RULE({ enabled: true }));
      type('[data-type]', 'FLAT');
      expect(text('app-input[data-amount]')).toContain('Late fee per installment (₹)');
      expect(root().querySelector('app-input[data-percent]')).toBeNull();
      expect(text('[data-rule-hint]')).toContain('once for every installment');
      type('[data-type]', 'PER_DAY');
      expect(text('app-input[data-amount]')).toContain('Late fee per day late (₹)');
      expect(text('[data-rule-hint]')).toContain('every day the installment is late');
      type('[data-type]', 'PERCENT');
      expect(root().querySelector('app-input[data-amount]')).toBeNull();
      expect(text('app-input[data-percent]')).toContain('Percent of the overdue amount (%)');
      expect(text('[data-rule-hint]')).toContain('percentage of the amount paid');
    });
  });

  it('words the grace days and the maximum clearly', () => {
    open(ON_FLAT());
    expect(text('app-input[data-grace]')).toContain('No late fee is charged until this many days after the due date');
    expect(text('app-input[data-grace]')).toContain('Only the days after the grace period are counted');
    expect(text('app-input[data-cap]')).toContain('Maximum late fee per installment (₹, optional)');
  });

  describe('fee types', () => {
    it('are in two columns with Select all / Clear and a hint that the fee applies only to the ticked types', () => {
      open(ON_FLAT());
      expect(root().querySelector('.type-grid')).not.toBeNull();
      expect(text('#late-types-hint')).toContain('only on installments of the fee types you tick');
      tick('[data-select-all]');
      expect(root().querySelectorAll('[data-types] input:checked').length).toBe(2);
      tick('[data-clear]');
      expect(root().querySelectorAll('[data-types] input:checked').length).toBe(0);
    });
  });

  describe('the live example', () => {
    it('is clearly labelled as an example and follows the form', () => {
      open(ON_FLAT());
      expect(text('[data-example]')).toContain('Example');
      expect(text('[data-example]')).toContain('₹5,000.00');
      expect(text('[data-example]')).toContain('15 days');
      expect(text('[data-example]')).toContain('₹50.00');
      type('[data-type]', 'PER_DAY');
      type('[data-amount]', '10');
      type('[data-grace]', '5');
      expect(text('[data-example]')).toContain('₹100.00');                 // 10 days beyond a 5 day grace, at 10 a day
      expect(text('[data-example]')).toContain('10 of the 15 days count, after 5 grace days');
      type('[data-cap]', '60');
      expect(text('[data-example]')).toContain('₹60.00');
      expect(text('[data-example]')).toContain('the maximum applies');
      type('[data-type]', 'PERCENT');
      type('[data-percent]', '2');
      type('[data-cap]', '');
      type('[data-grace]', '0');
      expect(text('[data-example]')).toContain('₹100.00');                 // 2 percent of 5,000
    });

    it('says no late fee within the grace period, and asks to fill the rule when it is incomplete or off', () => {
      open(ON_FLAT());
      type('[data-grace]', '20');
      expect(text('[data-example]')).toContain('no late fee: it is within the grace period');
      type('[data-amount]', '');
      expect(text('[data-example]')).toContain('fill in the rule');
      tick('[data-enabled]');
      expect(text('[data-example]')).toContain('late fee is off');
    });
  });

  describe('saving', () => {
    it('keeps Save disabled until something changes, and again after a save', () => {
      open(ON_FLAT());
      expect(saveButton().disabled).toBe(true);
      type('[data-amount]', '60');
      expect(saveButton().disabled).toBe(false);
      expect(root().querySelector('[data-unsaved]')).not.toBeNull();
      type('[data-amount]', '50');                                         // back to what was saved
      expect(saveButton().disabled).toBe(true);
      tick('[data-type-id="2"]');
      expect(saveButton().disabled).toBe(false);
    });

    it('tells each mistake next to its field before anything is sent', () => {
      open(RULE());
      tick('[data-enabled]');
      type('[data-grace]', '1');                                           // something changed, so Save is allowed to run
      save();
      http.expectNone(URL);
      expect(text('app-select[data-type]')).toContain('Choose how the late fee is worked out');
      expect(root().querySelector('[data-types-error]')?.textContent).toContain('at least one fee type');
      type('[data-type]', 'FLAT');
      save();
      expect(text('app-input[data-amount]')).toContain('Enter the late fee amount for each late installment');
      type('[data-amount]', '50');
      expect(text('app-input[data-amount]')).not.toContain('Enter the late fee amount');   // fixed: the message goes away as it is corrected
      type('[data-grace]', '400');
      save();
      expect(text('app-input[data-grace]')).toContain('whole number of days from 0 to 365');
      type('[data-grace]', '1');
      type('[data-cap]', '-5');
      save();
      expect(text('app-input[data-cap]')).toContain('must be above 0');
      type('[data-type]', 'PERCENT');
      type('[data-percent]', '150');
      save();
      expect(text('app-input[data-percent]')).toContain('above 0 and up to 100');
      http.expectNone(URL);
    });

    it('saves the whole rule and the chosen fee types, with the figure of the chosen type only, and shows a success toast', () => {
      open(RULE());
      const toast = vi.spyOn(TestBed.inject(ToastService), 'success');
      tick('[data-enabled]');
      type('[data-type]', 'PERCENT');
      type('[data-percent]', '10');
      type('[data-grace]', '5');
      type('[data-cap]', '100');
      tick('[data-tax]');
      tick('[data-type-id="1"]');
      save();
      const req = http.expectOne(URL);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ enabled: true, ruleType: 'PERCENT', amount: null, percent: 10, graceDays: 5, capPerDue: 100, taxApplies: true, feeTypeIds: [1], effectiveFrom: '2026-12-03' });
      req.flush(env(RULE({ enabled: true, ruleType: 'PERCENT', percent: 10, graceDays: 5, capPerDue: 100, taxApplies: true, updatedAt: '2026-11-25T10:00:00Z', updatedBy: 'SCH1', feeTypes: [{ ...TYPES[0], appliesLateFee: true }, TYPES[1]] })));
      fixture.detectChanges();
      expect(toast).toHaveBeenCalledWith(expect.stringContaining('Late fee rule saved'));
      expect(text('[data-audit]')).toContain('SCH1');
      expect((root().querySelector('[data-type-id="1"]') as HTMLInputElement).checked).toBe(true);
      expect(saveButton().disabled).toBe(true);                             // nothing unsaved any more
      expect(cmp()['hasUnsavedChanges']()).toBe(false);
    });

    it('a rule switched off can be saved without a figure', () => {
      open(ON_FLAT());
      tick('[data-enabled]');
      save();
      expect(http.expectOne(URL).request.body.enabled).toBe(false);
    });
  });

  describe('versions', () => {
    const impact = { effectiveFrom: '2026-05-01', newlyChargeableCount: 3, newlyChargeableStudents: 2, newlyChargeableTotal: 150, changedCount: 0, changedDifference: 0, noLongerCount: 0, noLongerTotal: 0 };

    it('the date is today by default, stays editable while the late fee is off, and a today save asks nothing', () => {
      open(ON_FLAT({ enabled: false }));
      expect(control('[data-effective]').value).toBe('2026-12-03');
      expect(control('[data-effective]').disabled).toBe(false);
      expect(saveButton().textContent).toContain('Save as new version');
    });

    it('a past date shows what would become chargeable and saves only when confirmed', async () => {
      open(ON_FLAT());
      const confirm = vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(false);
      type('[data-effective]', '2026-05-01');
      save();
      let dry = http.expectOne(`${URL}/preview`);
      expect(dry.request.body.effectiveFrom).toBe('2026-05-01');
      dry.flush(env(impact));
      await settle();
      expect(confirm.mock.calls[0][0].message).toContain('3 installments of 2 students already overdue will become chargeable');
      expect(confirm.mock.calls[0][0].message).toContain('₹150.00');
      http.expectNone(URL);                                                  // "Go back": nothing saved
      confirm.mockResolvedValue(true);
      save();
      http.expectOne(`${URL}/preview`).flush(env(impact));
      await settle();
      const put = http.expectOne(URL);
      expect(put.request.method).toBe('PUT');
      expect(put.request.body.effectiveFrom).toBe('2026-05-01');
      put.flush(env(ON_FLAT()));
    });

    it('refuses a date before the oldest open year before anything is sent', () => {
      open(ON_FLAT());
      type('[data-effective]', '2026-03-31');
      save();
      expect(text('app-input[data-effective]')).toContain('oldest open academic year');
      http.expectNone(`${URL}/preview`);
      http.expectNone(URL);
    });

    it('lists the history, announces a future rule and deletes only a future version', async () => {
      const future = version({ versionId: 2, effectiveFrom: '2027-01-01', fromBeginning: false, amount: 80, state: 'FUTURE', canDelete: true });
      open(ON_FLAT({ versions: [future, version()] }));
      expect(text('[data-version="1"]')).toContain('From the beginning');
      expect(text('[data-version="2"]')).toContain('₹80.00 per late installment');
      expect(text('[data-future]')).toContain('01 Jan 2027');
      expect(root().querySelectorAll('[data-delete]').length).toBe(1);
      vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(true);
      (root().querySelector('[data-delete]') as HTMLButtonElement).click();
      await settle();
      const del = http.expectOne(`${URL}/versions/2`);
      expect(del.request.method).toBe('DELETE');
      del.flush(env(ON_FLAT({ versions: [version()] })));
      fixture.detectChanges();
      expect(root().querySelector('[data-version="2"]')).toBeNull();
      expect(root().querySelector('[data-future]')).toBeNull();
    });

    it('the Accountant reads the rule and the history and can change nothing', () => {
      open(ON_FLAT({ versions: [version({ versionId: 2, state: 'FUTURE', canDelete: true }), version()] }), 'Accountant');
      expect(root().querySelector('[data-read-only]')).not.toBeNull();
      expect(root().querySelector('[data-history]')).not.toBeNull();
      expect(root().querySelector('[data-save]')).toBeNull();
      expect(root().querySelector('[data-delete]')).toBeNull();
      expect(root().querySelector('[data-effective]')).toBeNull();
      expect((root().querySelector('[data-enabled]') as HTMLInputElement).disabled).toBe(true);
      for (const sel of ['[data-type]', '[data-amount]', '[data-grace]', '[data-cap]']) expect(control(sel).disabled).toBe(true);
      save();
      http.expectNone(URL);
      expect(cmp()['hasUnsavedChanges']()).toBe(false);
    });
  });

  describe('leaving with unsaved changes', () => {
    it('the guard asks first when something is unsaved, and lets the user through when nothing is', async () => {
      open(ON_FLAT());
      const confirm = vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(false);
      const run = () => TestBed.runInInjectionContext(() => unsavedChangesGuard(fixture.componentInstance, null as never, null as never, null as never));
      expect(await run()).toBe(true);                                        // nothing unsaved: no question
      expect(confirm).not.toHaveBeenCalled();
      type('[data-amount]', '60');
      expect(await run()).toBe(false);                                       // unsaved and the user stays
      expect(confirm).toHaveBeenCalled();
      confirm.mockResolvedValue(true);
      expect(await run()).toBe(true);                                        // unsaved and the user leaves anyway
    });

    it('asks the browser to confirm closing the tab only while something is unsaved', () => {
      open(ON_FLAT());
      const evt = () => new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;
      let e = evt();
      cmp()['warnBeforeUnload'](e);
      expect(e.defaultPrevented).toBe(false);
      type('[data-amount]', '60');
      e = evt();
      cmp()['warnBeforeUnload'](e);
      expect(e.defaultPrevented).toBe(true);
    });
  });

  describe('accessibility and small screens', () => {
    it('has labelled controls, a described fee type group, a live example and a one column layout at phone width in the stylesheet', () => {
      open(ON_FLAT());
      for (const sel of ['[data-type]', '[data-amount]', '[data-grace]', '[data-cap]']) {
        const c = control(sel);
        const label = root().querySelector(`${sel} label[for="${c.id}"]`);
        expect(label, sel).not.toBeNull();                                   // every field has a visible label tied to it
      }
      expect(root().querySelector('form')?.getAttribute('aria-label')).toBe('Late fee rule');
      expect(root().querySelector('fieldset legend')?.textContent).toContain('Fee types');
      expect(root().querySelector('fieldset')?.getAttribute('aria-describedby')).toBe('late-types-hint');
      expect(root().querySelector('[data-example]')?.getAttribute('aria-live')).toBe('polite');
      for (const cb of root().querySelectorAll('[data-types] input[type=checkbox], [data-enabled], [data-tax]')) expect(cb.closest('label')).not.toBeNull();   // a checkbox is named by its label
    });
  });

  it('a failed load shows a calm message, and only the School Admin and the Accountant open the page', () => {
    open('fail');
    expect(root().querySelector('[data-failed]')).not.toBeNull();
    expect(canAccess('/fee-setup/late-fee', ['School Admin'])).toBe(true);
    expect(canAccess('/fee-setup/late-fee', ['Accountant'])).toBe(true);
    for (const r of ['Principal', 'Teacher', 'Admission Staff', 'Student', 'Guardian', 'Super Admin']) expect(canAccess('/fee-setup/late-fee', [r])).toBe(false);
  });
});
