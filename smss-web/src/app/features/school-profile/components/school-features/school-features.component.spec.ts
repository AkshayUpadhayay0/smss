import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { envelope } from '../../../../core/testing/onboarding-test-utils';
import { SchoolFeature } from '../../services/school-features.service';
import { SchoolFeaturesComponent, todayInIndia } from './school-features.component';

const URL = `${environment.apiUrl}/api/superadmin/schools/S1/features`;

const feature = (code: string, state: SchoolFeature['state'], enabledUntil: string | null = null): SchoolFeature =>
  ({ featureCode: code, featureName: code, isDefault: state === 'DEFAULT', isOpen: state !== 'LOCKED', state, enabledUntil });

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
    const press = (code: string, action: string) => row(code).querySelector<HTMLButtonElement>(`[data-action="${action}"] button`)!.click();
    return { fixture, row, press };
  }

  afterEach(() => http.verify());

  it('labels each state and offers no buttons for a feature every school has', () => {
    const { row } = open([feature('A', 'LOCKED'), feature('B', 'TRIAL', '2999-01-05'), feature('C', 'UNLOCKED'), feature('D', 'DEFAULT')]);
    expect(row('A').textContent).toContain('Locked');
    expect(row('B').textContent).toContain('Trial until 5 Jan 2999');
    expect(row('C').textContent).toContain('Unlocked');
    expect(row('D').textContent).toContain('Open to all schools');
    expect(row('D').querySelector('button')).toBeNull();
  });

  it('unlocks for good', () => {
    const { fixture, row, press } = open([feature('A', 'LOCKED')]);
    press('A', 'unlock');
    const req = http.expectOne(URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ featureCode: 'A', unlocked: true, enabledUntil: null });
    req.flush(envelope([feature('A', 'UNLOCKED')]));
    fixture.detectChanges();
    expect(row('A').textContent).toContain('Unlocked');
  });

  it('will not save a trial that ends in the past, and sends today or later', () => {
    const { fixture, row, press } = open([feature('A', 'LOCKED')]);
    press('A', 'trial');
    fixture.detectChanges();
    const input = row('A').querySelector<HTMLInputElement>('input[type="date"]')!;
    const type = (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const save = () => row('A').querySelector<HTMLButtonElement>('[data-action="save-trial"] button')!;

    type('2000-01-01');
    expect(save().disabled).toBe(true);
    type(todayInIndia());
    expect(save().disabled).toBe(false);
    save().click();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ featureCode: 'A', unlocked: true, enabledUntil: todayInIndia() });
    req.flush(envelope([feature('A', 'TRIAL', todayInIndia())]));
  });

  it('locks only after the confirmation', async () => {
    const { press } = open([feature('A', 'UNLOCKED')]);
    const dialog = TestBed.inject(ConfirmDialogService);

    press('A', 'lock');
    dialog.resolve(false);
    await Promise.resolve();
    http.expectNone(URL);

    press('A', 'lock');
    dialog.resolve(true);
    await Promise.resolve();
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({ featureCode: 'A', unlocked: false, enabledUntil: null });
    req.flush(envelope([feature('A', 'LOCKED')]));
  });

  it('uses the India date', () => {
    expect(todayInIndia(new Date('2026-12-09T20:00:00Z'))).toBe('2026-12-10');
  });
});
