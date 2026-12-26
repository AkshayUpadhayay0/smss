import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PARENT_PUSH_SETTINGS } from '../../../../core/config/parent-push';
import { unsavedChangesGuard } from '../../../../core/guards/unsaved-changes.guard';
import { errorInterceptor } from '../../../../core/interceptors/error.interceptor';
import { ToastService } from '../../../../core/services/toast.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { FeeReminderPreview, NotificationSettings } from '../../models/notification-settings.model';
import { SCHOOL_SETUP_ROUTES } from '../../school-setup.routes';
import { NotificationSettingsComponent } from './notification-settings.component';
import { environment } from '../../../../../environments/environment';

const API = environment.apiUrl;
const URL = `${API}/api/NotificationSettings`;
const PREVIEW_URL = `${URL}/fee-reminders/preview`;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const failure = (statusCode: number, message: string) => ({ status: false, statusCode, message, data: null });

const DEFAULTS: NotificationSettings = { feeReminderEnabled: false, feeReminderSendTime: '09:00', feeReminderGraceDays: 0, lastFeeReminderRunDate: null, absentAlertEnabled: false, absentAlertSendTime: '11:00', lastAbsentAlertRunDate: null, feeDueAlertEnabled: false, feeDueAlertDay: 1, feeDueAlertSendTime: '10:00', lastFeeDueAlertRunMonth: null, feeReminderTime2: '14:00', feeReminderTime3: '18:00', feeDueSoonDays: 4, feeOverdueMaxDays: null, absentPushEnabled: false, noticePushEnabled: false };
const SAVED: NotificationSettings = { feeReminderEnabled: true, feeReminderSendTime: '10:30', feeReminderGraceDays: 3, lastFeeReminderRunDate: '2026-11-18', absentAlertEnabled: true, absentAlertSendTime: '10:00', lastAbsentAlertRunDate: '2026-11-18', feeDueAlertEnabled: true, feeDueAlertDay: 5, feeDueAlertSendTime: '09:30', lastFeeDueAlertRunMonth: '2026-11-01', feeReminderTime2: '14:00', feeReminderTime3: '18:00', feeDueSoonDays: 4, feeOverdueMaxDays: null, absentPushEnabled: false, noticePushEnabled: false };
const PREVIEW: FeeReminderPreview = { date: '2026-11-19', graceDays: 3, parentsToRemind: 5, studentsToRemind: 7, withDevice: 3, withoutDevice: 2 };

describe('NotificationSettingsComponent', () => {
  let fixture: ComponentFixture<NotificationSettingsComponent>;
  let http: HttpTestingController;
  let toast: ToastService;
  const el = () => fixture.nativeElement as HTMLElement;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>; // protected members
  const button = (label: string) => [...el().querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes(label));
  const field = (name: string) => el().querySelector<HTMLInputElement>(`app-input[formcontrolname="${name}"] input`)!;
  const type = (name: string, value: string) => {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  /** Opens the screen; `answer` is the load's reply (settings, or a failure). */
  function open(answer: NotificationSettings | { status: number; body: object } = DEFAULTS) {
    fixture = TestBed.createComponent(NotificationSettingsComponent);
    fixture.detectChanges();
    const req = http.expectOne(URL);
    if ('status' in answer && typeof answer.status === 'number') req.flush(answer.body, { status: answer.status, statusText: 'Error' });
    else req.flush(env(answer));
    fixture.detectChanges();
  }

  /** The build flag as this test's screen sees it (read when the component is created). */
  let parentPush = true;

  beforeEach(() => {
    parentPush = true;
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'sch2026006', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([errorInterceptor])), provideHttpClientTesting(), provideRouter([]), { provide: PARENT_PUSH_SETTINGS, useFactory: () => parentPush }],
    });
    http = TestBed.inject(HttpTestingController);
    toast = TestBed.inject(ToastService);
    vi.spyOn(toast, 'success');
    vi.spyOn(toast, 'error');
  });
  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    clearSessions();
  });

  describe('loading', () => {
    it('shows the title, the explanation and the defaults (off, 09:00, 0 days) when nothing was saved', () => {
      open();
      expect(el().textContent).toContain('Notification Settings');
      expect(el().textContent).toContain('before the due date one a day');
      expect(el().textContent).toContain('never an amount');
      expect(el().querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
      expect(field('feeReminderSendTime').value).toBe('09:00');
      expect(field('feeReminderGraceDays').value).toBe('0');
    });

    it('shows saved settings and starts clean: no save bar', () => {
      open(SAVED);
      expect(el().querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
      expect(field('feeReminderSendTime').value).toBe('10:30');
      expect(field('feeReminderGraceDays').value).toBe('3');
      expect(el().textContent).toContain('2026-11-18');
      expect(el().querySelector('.savebar')).toBeNull();
    });

    it('a failed load shows a clear message with Try again, and retrying loads the screen', () => {
      open({ status: 500, body: failure(500, 'boom') });
      expect(el().textContent).toContain('could not be loaded');
      expect(el().querySelector('form')).toBeNull();
      expect(toast.error).not.toHaveBeenCalled(); // the screen has its own message
      button('Try again')!.click();
      http.expectOne(URL).flush(env(SAVED));
      fixture.detectChanges();
      expect(el().querySelector('form')).not.toBeNull();
      expect(field('feeReminderSendTime').value).toBe('10:30');
    });
  });

  describe('403 (not a School Admin)', () => {
    it('a refused load says who may use the screen, hides the form and offers no retry', () => {
      open({ status: 403, body: failure(403, 'Only a School Admin can manage notification settings.') });
      expect(el().textContent).toContain('Only a School Admin');
      expect(el().querySelector('form')).toBeNull();
      expect(button('Try again')).toBeUndefined();
      expect(button('Save settings')).toBeUndefined();
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("a refused save shows the server's reason and keeps what was typed", () => {
      open(DEFAULTS);
      cmp()['form'].controls.feeReminderEnabled.setValue(true);
      fixture.detectChanges();
      button('Save settings')!.click();
      http.expectOne(URL).flush(failure(403, 'Only a School Admin can manage notification settings.'), { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();
      expect(toast.error).toHaveBeenCalledWith('Only a School Admin can manage notification settings.');
      expect(toast.success).not.toHaveBeenCalled();
      expect(cmp()['form'].controls.feeReminderEnabled.value).toBe(true);
      expect(button('Save settings')!.disabled).toBe(false); // can try again
    });
  });

  describe('absence messages to parents', () => {
    it('are off at 11:00 by default and send only what the school switched on', () => {
      open(DEFAULTS);
      expect(cmp()['form'].controls.absentAlertEnabled.value).toBe(false);
      expect(field('absentAlertSendTime').value).toBe('11:00');
      expect(el().textContent).toContain('Absence messages are off');

      cmp()['form'].controls.absentAlertEnabled.setValue(true);
      type('absentAlertSendTime', '10:15');
      expect(button('Save settings')!.disabled).toBe(false);
      button('Save settings')!.click();
      const req = http.expectOne(URL);
      expect(req.request.body).toEqual({ feeReminderEnabled: false, feeReminderSendTime: '09:00', feeReminderGraceDays: 0, absentAlertEnabled: true, absentAlertSendTime: '10:15', feeDueAlertEnabled: false, feeDueAlertDay: 1, feeDueAlertSendTime: '10:00', feeReminderTime2: '14:00', feeReminderTime3: '18:00', feeDueSoonDays: 4, feeOverdueMaxDays: 0, absentPushEnabled: false, noticePushEnabled: false });
      req.flush(env({ ...DEFAULTS, absentAlertEnabled: true, absentAlertSendTime: '10:15' }));
    });

    it('refuses a time that is not HH:mm', () => {
      open(DEFAULTS);
      type('absentAlertSendTime', '25:00');
      expect(cmp()['form'].controls.absentAlertSendTime.valid).toBe(false);
      expect(button('Save settings')!.disabled).toBe(true);
    });
  });

  describe('fee due messages to parents', () => {
    it('are off, on day 1 at 10:00 by default, and the exact request carries the school\'s choice', () => {
      open(DEFAULTS);
      expect(cmp()['form'].controls.feeDueAlertEnabled.value).toBe(false);
      expect(field('feeDueAlertDay').value).toBe('1');
      expect(field('feeDueAlertSendTime').value).toBe('10:00');
      expect(el().textContent).toContain('Fee due messages are off');

      cmp()['form'].controls.feeDueAlertEnabled.setValue(true);
      type('feeDueAlertDay', '7');
      type('feeDueAlertSendTime', '09:15');
      button('Save settings')!.click();
      const req = http.expectOne(URL);
      expect(req.request.body).toEqual({
        feeReminderEnabled: false, feeReminderSendTime: '09:00', feeReminderGraceDays: 0, absentAlertEnabled: false, absentAlertSendTime: '11:00',
        feeDueAlertEnabled: true, feeDueAlertDay: 7, feeDueAlertSendTime: '09:15',
        feeReminderTime2: '14:00', feeReminderTime3: '18:00', feeDueSoonDays: 4, feeOverdueMaxDays: 0, absentPushEnabled: false, noticePushEnabled: false,
      });
      req.flush(env({ ...DEFAULTS, feeDueAlertEnabled: true, feeDueAlertDay: 7, feeDueAlertSendTime: '09:15' }));
    });

    it('refuses a day outside 1 to 28 and a time that is not HH:mm', () => {
      open(DEFAULTS);
      for (const bad of ['0', '29', '31', '', '1.5', 'x']) {
        type('feeDueAlertDay', bad);
        expect(cmp()['form'].controls.feeDueAlertDay.valid).toBe(false);
      }
      type('feeDueAlertDay', '28');
      expect(cmp()['form'].controls.feeDueAlertDay.valid).toBe(true);
      type('feeDueAlertSendTime', '24:00');
      expect(cmp()['form'].controls.feeDueAlertSendTime.valid).toBe(false);
      expect(button('Save settings')!.disabled).toBe(true);
    });
  });

  describe('app notification settings', () => {
    const save = () => {
      button('Save settings')!.click();
      return http.expectOne(URL);
    };
    const set = (name: string, on: boolean) => {
      cmp()['form'].controls[name].setValue(on);
      fixture.detectChanges();
    };

    it('a school from before shows empty 2nd and 3rd times and no day limit, and starts clean', () => {
      open({ ...DEFAULTS, feeReminderTime2: null, feeReminderTime3: null });
      expect(field('feeReminderTime2').value).toBe('');
      expect(field('feeReminderTime3').value).toBe('');
      expect(field('feeDueSoonDays').value).toBe('4');
      expect(field('feeOverdueMaxDays').value).toBe('');
      expect(el().querySelector('.savebar')).toBeNull();
    });

    it('sends the new choices; cleared fields go as "" and 0', () => {
      open({ ...DEFAULTS, feeOverdueMaxDays: 30 });
      type('feeReminderTime2', '');
      type('feeReminderTime3', '20:00');
      type('feeDueSoonDays', '0');
      type('feeOverdueMaxDays', '');
      set('absentPushEnabled', true);
      set('noticePushEnabled', true);
      const req = save();
      expect(req.request.body).toMatchObject({ feeReminderTime2: '', feeReminderTime3: '20:00', feeDueSoonDays: 0, feeOverdueMaxDays: 0, absentPushEnabled: true, noticePushEnabled: true });
      req.flush(env({ ...DEFAULTS, feeReminderTime2: null }));
    });

    it.each([
      ['feeReminderSendTime', '06:59'],
      ['feeReminderTime2', '21:01'],
      ['feeReminderTime3', '23:00'],
      ['feeDueSoonDays', '31'],
      ['feeDueSoonDays', ''],
      ['feeOverdueMaxDays', '0'],
      ['feeOverdueMaxDays', '366'],
      ['feeOverdueMaxDays', '1.5'],
    ])('%s "%s" blocks Save', (name, bad) => {
      open(DEFAULTS);
      type(name, bad);
      expect(button('Save settings')!.disabled).toBe(true);
    });

    it('two reminder times may not be the same', () => {
      open(DEFAULTS);
      type('feeReminderTime2', '18:00');
      expect(el().textContent).toContain('must all be different');
      expect(button('Save settings')!.disabled).toBe(true);
    });

    it('the absence time is held to 07:00-21:00 only while the app notification is on, and stays editable for it', () => {
      open(DEFAULTS);
      set('absentPushEnabled', true);
      expect(field('absentAlertSendTime').matches(':disabled')).toBe(false); // WhatsApp is off
      type('absentAlertSendTime', '06:00');
      expect(el().textContent).toContain('With absence app notifications on');
      expect(button('Save settings')!.disabled).toBe(true);
      set('absentPushEnabled', false);
      expect(button('Save settings')!.disabled).toBe(false);
    });
  });

  describe('a time saved before the 07:00-21:00 rule', () => {
    const OLD = { ...SAVED, feeReminderSendTime: '06:00' };

    it('never blocks a save of something else', () => {
      open(OLD);
      type('feeReminderGraceDays', '5');
      expect(button('Save settings')!.disabled).toBe(false);
      button('Save settings')!.click();
      http.expectOne(URL).flush(env({ ...OLD, feeReminderGraceDays: 5 }));
    });

    it('is refused once it is changed to another time outside the hours', () => {
      open(OLD);
      type('feeReminderSendTime', '06:30');
      expect(el().textContent).toContain('between 07:00 and 21:00');
      expect(button('Save settings')!.disabled).toBe(true);
    });

    it('is refused when the reminders are being switched on', () => {
      open({ ...OLD, feeReminderEnabled: false });
      cmp()['form'].controls.feeReminderEnabled.setValue(true);
      fixture.detectChanges();
      expect(button('Save settings')!.disabled).toBe(true);
      expect(el().textContent).toContain('between 07:00 and 21:00');
    });
  });

  describe('the build flag for the parent push controls', () => {
    const NEW_CONTROLS = ['feeReminderTime2', 'feeReminderTime3', 'feeDueSoonDays', 'feeOverdueMaxDays'];

    it('on: shows the new controls', () => {
      open();
      for (const name of NEW_CONTROLS) expect(field(name)).not.toBeNull();
      expect(el().textContent).toContain('Absence notifications (app)');
      expect(el().textContent).toContain('Notice notifications (app)');
    });

    it('off: hides them, keeps the old wording, and sends none of the new fields', () => {
      parentPush = false;
      open({ ...DEFAULTS, feeReminderTime2: '14:00' });
      for (const name of NEW_CONTROLS) expect(field(name)).toBeNull();
      expect(el().textContent).not.toContain('Absence notifications (app)');
      expect(el().textContent).not.toContain('Notice notifications (app)');
      expect(el().textContent).toContain('one push notification a day');
      expect(el().querySelectorAll('.chip')).toHaveLength(3);

      type('feeReminderSendTime', '14:00'); // the hidden second slot must not block this
      button('Save settings')!.click();
      const req = http.expectOne(URL);
      expect(Object.keys(req.request.body).sort()).toEqual([
        'absentAlertEnabled', 'absentAlertSendTime', 'feeDueAlertDay', 'feeDueAlertEnabled', 'feeDueAlertSendTime', 'feeReminderEnabled', 'feeReminderGraceDays', 'feeReminderSendTime',
      ]);
      req.flush(env({ ...DEFAULTS, feeReminderSendTime: '14:00' }));
    });
  });

  describe('saving', () => {
    it('has no save bar until something changes, then PUTs the exact request and shows a clean state', () => {
      open(DEFAULTS);
      expect(button('Save settings')).toBeUndefined();

      cmp()['form'].controls.feeReminderEnabled.setValue(true);
      type('feeReminderSendTime', '10:30');
      type('feeReminderGraceDays', '3');
      expect(el().querySelector('.unsaved')).not.toBeNull();
      expect(button('Save settings')!.disabled).toBe(false);

      button('Save settings')!.click();
      const req = http.expectOne(URL);
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual({ feeReminderEnabled: true, feeReminderSendTime: '10:30', feeReminderGraceDays: 3, absentAlertEnabled: false, absentAlertSendTime: '11:00', feeDueAlertEnabled: false, feeDueAlertDay: 1, feeDueAlertSendTime: '10:00', feeReminderTime2: '14:00', feeReminderTime3: '18:00', feeDueSoonDays: 4, feeOverdueMaxDays: 0, absentPushEnabled: false, noticePushEnabled: false });
      fixture.detectChanges();
      expect(button('Saving')!.disabled).toBe(true); // loading state: no double submit
      req.flush(env(SAVED));
      fixture.detectChanges();

      expect(toast.success).toHaveBeenCalledOnce();
      expect(el().querySelector('.savebar')).toBeNull();
    });

    it('turning a value back to what is saved removes the save bar', () => {
      open(SAVED);
      type('feeReminderGraceDays', '4');
      expect(button('Save settings')!.disabled).toBe(false);
      type('feeReminderGraceDays', '3');
      expect(el().querySelector('.savebar')).toBeNull();
    });

    it("a failed save toasts the server's message and keeps the typed values", () => {
      open(DEFAULTS);
      type('feeReminderGraceDays', '5');
      button('Save settings')!.click();
      http.expectOne(URL).flush(failure(400, 'The send time must look like 09:00 (24-hour, India time).'), { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(toast.error).toHaveBeenCalledWith('The send time must look like 09:00 (24-hour, India time).');
      expect(toast.success).not.toHaveBeenCalled();
      expect(field('feeReminderGraceDays').value).toBe('5');
      expect(button('Save settings')!.disabled).toBe(false);
    });
  });

  describe('validation (same limits as the server)', () => {
    it.each(['-1', '31', '1.5', 'abc', ''])('grace period "%s" is refused: message shown, Save disabled, nothing sent', (bad) => {
      open(DEFAULTS);
      type('feeReminderGraceDays', bad);
      expect(cmp()['form'].controls.feeReminderGraceDays.valid).toBe(false);
      expect(el().textContent).toMatch(/0 (to|and) 30/);
      expect(button('Save settings')!.disabled).toBe(true);
      cmp()['save']();
      http.expectNone(URL);
    });

    it.each(['0', '1', '30'])('grace period "%s" is accepted', (good) => {
      open(DEFAULTS);
      type('feeReminderGraceDays', good);
      expect(cmp()['form'].controls.feeReminderGraceDays.valid).toBe(true);
    });

    it.each(['', '24:00', '9:00', '09:60', 'ab:cd', '09:00:00'])('send time "%s" is refused: message shown, Save disabled, nothing sent', (bad) => {
      open(SAVED);
      type('feeReminderSendTime', bad);
      expect(cmp()['form'].controls.feeReminderSendTime.valid).toBe(false);
      expect(el().textContent).toContain('24-hour, India time');
      expect(button('Save settings')!.disabled).toBe(true);
      cmp()['save']();
      http.expectNone(URL);
    });

    it.each(['07:00', '09:05', '21:00'])('send time "%s" is accepted', (good) => {
      open(SAVED);
      type('feeReminderSendTime', good);
      expect(cmp()['form'].controls.feeReminderSendTime.valid).toBe(true);
    });
  });

  describe('layout', () => {
    const chips = () => [...el().querySelectorAll('.chip')].map((c) => c.textContent!.trim());
    const fieldsets = () => [...el().querySelectorAll<HTMLFieldSetElement>('fieldset.fields')];
    const toggle = (name: string, on: boolean) => {
      cmp()['form'].controls[name].setValue(on);
      fixture.detectChanges();
    };

    it('groups the cards under the two channel headings, each with its badge', () => {
      open();
      expect([...el().querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['App notifications (push)', 'WhatsApp messages to parents']);
      expect([...el().querySelectorAll('.badge')].map((b) => b.textContent!.trim())).toEqual(['Push', 'WhatsApp']);
      expect([...el().querySelectorAll('h3')].map((h) => h.textContent)).toEqual([
        'Fee reminders', 'Preview today', 'Absence notifications (app)', 'Notice notifications (app)', 'Absence messages to parents (WhatsApp)', 'Fee due messages to parents (WhatsApp)',
      ]);
    });

    it('keeps every stated rule behind "How this works"', () => {
      open();
      const details = [...el().querySelectorAll('details')].map((d) => d.textContent!.replace(/\s+/g, ' '));
      expect(details).toHaveLength(3);
      expect(details[0]).toContain('until the dues are paid. The message shows names and due dates, never an amount.');
      expect(details[1]).toContain('approved leave for the day are skipped, and so are guardians without consent or a WhatsApp number');
      expect(details[1]).toContain('at most once a day');
      expect(details[2]).toContain('earlier dues included, late fee not) and the last due date of the month');
      expect(details[2]).toContain('only dues are older are not messaged here');
      expect(details[2]).toContain('at most once a month');
    });

    it('shows On / Off in each card header and disables a card\'s fields while it is off', () => {
      open();
      expect(chips()).toEqual(['Off', 'Off', 'Off', 'Off', 'Off']);
      expect(fieldsets().map((f) => f.disabled)).toEqual([true, true, true]);
      expect(field('feeReminderSendTime').matches(':disabled')).toBe(true);
      toggle('absentAlertEnabled', true);
      expect(chips()).toEqual(['Off', 'Off', 'Off', 'On', 'Off']);
      expect(fieldsets().map((f) => f.disabled)).toEqual([true, false, true]);
      expect(field('absentAlertSendTime').matches(':disabled')).toBe(false);
    });

    it('a bad value left in a switched-off card still blocks Save, and the bar says why', () => {
      open(SAVED);
      type('feeReminderGraceDays', '99');
      toggle('feeReminderEnabled', false);
      expect(button('Save settings')!.disabled).toBe(true);
      expect(el().querySelector('.savebar')!.textContent).toContain('Fix the highlighted fields');
    });

    it('shows a skeleton while loading', () => {
      fixture = TestBed.createComponent(NotificationSettingsComponent);
      fixture.detectChanges();
      expect(el().querySelector('[data-state="loading"] .sk')).not.toBeNull();
      expect(el().querySelector('form')).toBeNull();
      http.expectOne(URL).flush(env(DEFAULTS));
    });
  });

  describe('unsaved changes', () => {
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    it('Discard puts the saved values back and sends nothing', () => {
      open(SAVED);
      type('feeReminderGraceDays', '9');
      button('Discard')!.click();
      fixture.detectChanges();
      expect(field('feeReminderGraceDays').value).toBe('3');
      expect(el().querySelector('.savebar')).toBeNull();
    });

    it('warns on leaving only while something is unsaved (route guard and browser)', () => {
      open(SAVED);
      const page = fixture.componentInstance;
      expect(page.hasUnsavedChanges()).toBe(false);
      expect(unload()).toBe(false);
      type('feeReminderGraceDays', '9');
      expect(page.hasUnsavedChanges()).toBe(true);
      expect(unload()).toBe(true);
    });

    it('the route asks before leaving', () => {
      const route = SCHOOL_SETUP_ROUTES.find((r) => r.path === 'school-setup/notifications')!;
      expect(route.canDeactivate).toEqual([unsavedChangesGuard]);
    });
  });

  describe('Preview today', () => {
    it('GETs the preview (and sends nothing else) and shows the three counts and the note', () => {
      open(SAVED);
      button('Preview today')!.click();
      const req = http.expectOne(PREVIEW_URL);
      expect(req.request.method).toBe('GET');
      fixture.detectChanges();
      expect(button('Checking')!.disabled).toBe(true);
      req.flush(env(PREVIEW));
      fixture.detectChanges();

      const stats = [...el().querySelectorAll('.stat')].map((s) => s.textContent!.replace(/\s+/g, ' ').trim());
      expect(stats).toEqual(['5Parents would be reminded', '3Have the app registered', '2Do not have the app registered']);
      expect(el().textContent).toContain('Parents without the app registered will not receive anything');
      expect(button('Preview today')!.disabled).toBe(false);
    });

    it('while the form has unsaved changes it says the preview uses the saved settings', () => {
      open(SAVED);
      expect(el().textContent).not.toContain('The preview uses your saved settings');
      type('feeReminderGraceDays', '9');
      expect(el().textContent).toContain('The preview uses your saved settings');
    });

    it('a failed preview shows its own message (no stale counts) and the screen keeps working', () => {
      open(SAVED);
      button('Preview today')!.click();
      http.expectOne(PREVIEW_URL).flush(failure(500, 'boom'), { status: 500, statusText: 'Server Error' });
      fixture.detectChanges();
      expect(el().querySelector('.error')?.textContent).toContain('preview could not be loaded');
      expect(el().querySelector('.stat')).toBeNull();
      expect(toast.error).not.toHaveBeenCalled();

      button('Preview today')!.click();
      http.expectOne(PREVIEW_URL).flush(env(PREVIEW));
      fixture.detectChanges();
      expect(el().querySelector('.error')).toBeNull();
      expect(el().querySelectorAll('.stat')).toHaveLength(3);
    });

    it("a refused preview (403) shows the server's reason", () => {
      open(SAVED);
      button('Preview today')!.click();
      http.expectOne(PREVIEW_URL).flush(failure(403, 'Only a School Admin can manage notification settings.'), { status: 403, statusText: 'Forbidden' });
      fixture.detectChanges();
      expect(el().querySelector('.error')?.textContent).toContain('Only a School Admin');
    });

    it('a successful save clears an older preview (it described the old settings)', () => {
      open(DEFAULTS);
      button('Preview today')!.click();
      http.expectOne(PREVIEW_URL).flush(env(PREVIEW));
      fixture.detectChanges();
      expect(el().querySelector('.stat')).not.toBeNull();

      type('feeReminderGraceDays', '2');
      button('Save settings')!.click();
      http.expectOne(URL).flush(env({ ...DEFAULTS, feeReminderGraceDays: 2 }));
      fixture.detectChanges();
      expect(el().querySelector('.stat')).toBeNull();
    });
  });
});
