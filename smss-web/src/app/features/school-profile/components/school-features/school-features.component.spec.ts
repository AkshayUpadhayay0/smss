import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { envelope } from '../../../../core/testing/onboarding-test-utils';
import { SchoolFeature } from '../../services/school-features.service';
import { FEATURE_WARNINGS } from './feature-warnings';
import { SchoolFeaturesComponent, todayInIndia } from './school-features.component';

const URL = `${environment.apiUrl}/api/superadmin/schools/S1/features`;

const feature = (code: string, state: SchoolFeature['state'], extra: Partial<SchoolFeature> = {}): SchoolFeature => ({
  featureCode: code, featureName: code, area: 'Students', isDefault: true, isOpen: state !== 'LOCKED', hasOverride: false, state, enabledUntil: null, ...extra,
});

describe('SchoolFeaturesComponent (Super Admin)', () => {
  let http: HttpTestingController;

  function open(list: SchoolFeature[]) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(SchoolFeaturesComponent);
    fixture.componentRef.setInput('schoolId', 'S1');
    fixture.detectChanges();
    http.expectOne(URL).flush(envelope(list));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const row = (code: string) => el.querySelector<HTMLElement>(`[data-feature="${code}"]`)!;
    const button = (code: string, action: string) => row(code).querySelector<HTMLButtonElement>(`[data-action="${action}"] button`);
    const press = (code: string, action: string) => button(code, action)!.click();
    const bulk = (action: string) => el.querySelector<HTMLButtonElement>(`.bulk [data-action="${action}"] button`)!;
    const dialog = TestBed.inject(ConfirmDialogService);
    const asked = () => dialog.state()?.message ?? null;
    const answer = async (ok: boolean) => {
      dialog.resolve(ok);
      await Promise.resolve();
    };
    const typeDate = (scope: string, value: string) => {
      fixture.detectChanges();
      const input = el.querySelector<HTMLInputElement>(`${scope} input[type="date"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, el, row, button, press, bulk, asked, answer, typeDate };
  }

  afterEach(() => http.verify());

  it('groups by area and says which settings are the default', () => {
    const { el, row } = open([
      feature('STUDENTS', 'UNLOCKED'),
      feature('PROMOTION', 'TRIAL', { hasOverride: true, enabledUntil: '2999-01-05' }),
      feature('FEES', 'LOCKED', { area: 'Fees', hasOverride: true }),
    ]);
    expect([...el.querySelectorAll('h4')].map((h) => h.textContent?.trim())).toEqual(['Students', 'Fees']);
    expect(row('STUDENTS').querySelector('.pill')!.textContent?.trim()).toBe('Unlocked (default)');
    expect(row('PROMOTION').querySelector('.pill')!.textContent?.trim()).toBe('Trial until 5 Jan 2999');
    expect(row('FEES').querySelector('.pill')!.textContent?.trim()).toBe('Locked');
  });

  it('shows the Timetable and Fee Setup notes on the card, and no others', () => {
    const { row } = open([feature('TIMETABLE', 'UNLOCKED'), feature('FEE_SETUP', 'UNLOCKED'), feature('FEES', 'UNLOCKED')]);
    expect(row('TIMETABLE').querySelector('.note')!.textContent).toContain('teachers cannot post homework, tests or marks');
    expect(row('FEE_SETUP').querySelector('.note')!.textContent).toContain('transport billing');
    expect(row('FEES').querySelector('.note')).toBeNull();
  });

  it('locks only after a confirmation that names what else is affected', async () => {
    const { press, asked, answer } = open([feature('TIMETABLE', 'UNLOCKED')]);
    press('TIMETABLE', 'lock');
    expect(asked()).toContain(`Also affected: ${FEATURE_WARNINGS.TIMETABLE}`);
    await answer(false);
    http.expectNone(URL);

    press('TIMETABLE', 'lock');
    await answer(true);
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ featureCode: 'TIMETABLE', unlocked: false, enabledUntil: null });
    req.flush(envelope([feature('TIMETABLE', 'LOCKED', { hasOverride: true })]));
  });

  it('unlocks for good without asking', () => {
    const { fixture, row, press } = open([feature('A', 'LOCKED')]);
    press('A', 'unlock');
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ featureCode: 'A', unlocked: true, enabledUntil: null });
    req.flush(envelope([feature('A', 'UNLOCKED', { hasOverride: true })]));
    fixture.detectChanges();
    expect(row('A').textContent).toContain('Unlocked');
  });

  it('will not save a trial that ends in the past, and sends today or later', async () => {
    const { row, press, typeDate } = open([feature('A', 'LOCKED')]);
    press('A', 'trial');
    const save = () => row('A').querySelector<HTMLButtonElement>('[data-action="save-trial"] button')!;

    typeDate('[data-feature="A"]', '2000-01-01');
    expect(save().disabled).toBe(true);
    typeDate('[data-feature="A"]', todayInIndia());
    save().click();
    await Promise.resolve();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ featureCode: 'A', unlocked: true, enabledUntil: todayInIndia() });
    req.flush(envelope([feature('A', 'TRIAL', { hasOverride: true, enabledUntil: todayInIndia() })]));
  });

  it('warns before a trial on a feature that is open now', async () => {
    const { row, press, typeDate, asked, answer } = open([feature('A', 'UNLOCKED')]);
    press('A', 'trial');
    typeDate('[data-feature="A"]', '2999-01-05');
    row('A').querySelector<HTMLButtonElement>('[data-action="save-trial"] button')!.click();
    expect(asked()).toContain('After 5 Jan 2999 it will be locked.');
    await answer(false);
    http.expectNone(URL);
  });

  it('"Use default" asks only when it takes the feature away', async () => {
    const lockedByDefault = feature('INVENTORY', 'UNLOCKED', { isDefault: false, hasOverride: true });
    const { button, press, asked, answer } = open([lockedByDefault, feature('FEES', 'LOCKED', { hasOverride: true }), feature('LEAVE', 'UNLOCKED')]);
    expect(button('LEAVE', 'reset')).toBeNull();

    press('INVENTORY', 'reset');
    expect(asked()).toContain('By default it is locked');
    await answer(false);
    http.expectNone(`${URL}/reset`);

    press('FEES', 'reset');
    expect(asked()).toBeNull();
    const req = http.expectOne(`${URL}/reset`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ featureCode: 'FEES' });
    req.flush(envelope([lockedByDefault]));
  });

  it('unlocks all and locks all after a confirmation', async () => {
    const { fixture, bulk, asked, answer } = open([feature('FEES', 'UNLOCKED'), feature('LEAVE', 'UNLOCKED'), feature('INVENTORY', 'LOCKED', { isDefault: false })]);

    bulk('lock-all').click();
    expect(asked()).toContain('keeps only the Dashboard, School Profile and School Setup');
    expect(asked()).toContain(`• FEES: ${FEATURE_WARNINGS.FEES}`);
    expect(asked()).not.toContain('• LEAVE');
    await answer(true);
    let req = http.expectOne(`${URL}/all`);
    expect(req.request.body).toEqual({ action: 'LOCK_ALL', enabledUntil: null });
    req.flush(envelope([feature('FEES', 'LOCKED', { hasOverride: true })]));
    fixture.detectChanges();

    bulk('unlock-all').click();
    await answer(true);
    req = http.expectOne(`${URL}/all`);
    expect(req.request.body).toEqual({ action: 'UNLOCK_ALL', enabledUntil: null });
    req.flush(envelope([feature('FEES', 'UNLOCKED', { hasOverride: true })]));
  });

  it('trials only what is locked now, and has nothing to trial when everything is open', async () => {
    const { fixture, el, bulk, asked, answer, typeDate } = open([feature('FEES', 'UNLOCKED'), feature('INVENTORY', 'LOCKED', { isDefault: false })]);
    bulk('trial-all').click();
    typeDate('.bulk', '2999-01-05');
    el.querySelector<HTMLButtonElement>('[data-action="save-trial-all"] button')!.click();
    expect(asked()).toContain('locked now: INVENTORY.');
    await answer(true);
    const req = http.expectOne(`${URL}/all`);
    expect(req.request.body).toEqual({ action: 'TRIAL_ALL', enabledUntil: '2999-01-05' });
    req.flush(envelope([feature('FEES', 'UNLOCKED')]));
    fixture.detectChanges();
    expect(bulk('trial-all').disabled).toBe(true);
    expect(bulk('unlock-all').disabled).toBe(true);
  });

  it('uses the India date', () => {
    expect(todayInIndia(new Date('2026-12-09T20:00:00Z'))).toBe('2026-12-10');
  });
});
