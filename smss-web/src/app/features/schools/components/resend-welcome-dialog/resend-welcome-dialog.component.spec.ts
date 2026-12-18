import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { ResendWelcomeDialogComponent } from './resend-welcome-dialog.component';

const URL = `${environment.apiUrl}/api/Schools/sch1/resend-welcome`;
const ok = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const PREVIEW = { schoolId: 'sch1', schoolName: 'Green Valley School', maskedEmail: 'p***@greenvalley.example', maskedWhatsApp: '+91******3210', resendsLeftIn24Hours: 3, maxResendsPer24Hours: 3 };
const RESULT = (over: Record<string, unknown> = {}) => ({ schoolId: 'sch1', whatsApp: { status: 'QUEUED' }, email: { status: 'SENT' }, resendsLeftIn24Hours: 2, ...over });

describe('ResendWelcomeDialogComponent', () => {
  let fixture: ComponentFixture<ResendWelcomeDialogComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const confirmButton = () => el().querySelector<HTMLButtonElement>('[data-action="confirm"] button')!;

  function open(preview: unknown = PREVIEW) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ResendWelcomeDialogComponent);
    fixture.componentRef.setInput('schoolId', 'sch1');
    fixture.componentRef.setInput('schoolName', 'Green Valley School');
    fixture.detectChanges();
    if (preview) http.expectOne(URL).flush(ok(preview));
    fixture.detectChanges();
  }
  afterEach(() => http.verify());

  it('shows a loading state, then the confirmation with the MASKED email and number', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ResendWelcomeDialogComponent);
    fixture.componentRef.setInput('schoolId', 'sch1');
    fixture.detectChanges();
    expect(text()).toContain('Loading');
    http.expectOne(URL).flush(ok(PREVIEW));
    fixture.detectChanges();
    expect(text()).toContain(
      "This creates a new temporary password, emails it to p***@greenvalley.example, and sends a WhatsApp message to +91******3210. The school's current password will stop working.",
    );
    expect(text()).not.toContain('Loading');
  });

  it('reads the preview with a GET and sends nothing until the button is pressed', () => {
    open();
    http.expectNone({ method: 'POST', url: URL });
    expect(confirmButton().disabled).toBe(false);
  });

  it('says so when the school has no email or no WhatsApp number', () => {
    open({ ...PREVIEW, maskedEmail: null, maskedWhatsApp: null });
    expect(text()).toContain('no email address on file');
    expect(text()).toContain('no WhatsApp number on file');
  });

  it('posts once with no body, disables the button while it runs, then shows each channel', () => {
    open();
    confirmButton().click();
    fixture.detectChanges();
    const req = http.expectOne({ method: 'POST', url: URL });
    expect(req.request.body).toEqual({});                     // the server finds the school, its admin login and contacts itself
    expect(confirmButton().disabled).toBe(true);
    expect(text()).toContain('Sending…');
    confirmButton().click();                                  // a second click while running does nothing
    http.expectNone({ method: 'POST', url: URL });
    req.flush(ok(RESULT()));
    fixture.detectChanges();
    expect(text()).toContain('Welcome resent');
    expect(text()).toContain('Email: sent with the new temporary password.');
    expect(text()).toContain('WhatsApp: queued.');
    expect(text()).toContain('2 resends are left');
    expect(el().querySelector('[data-action="confirm"]')).toBeNull();
  });

  it('shows a skipped WhatsApp (no number) and a failed email (the password is already changed)', () => {
    open();
    confirmButton().click();
    http.expectOne({ method: 'POST', url: URL }).flush(ok(RESULT({ whatsApp: { status: 'SKIPPED', code: 'NO_NUMBER' }, email: { status: 'FAILED', code: 'EMAIL_FAILED' } })));
    fixture.detectChanges();
    expect(text()).toContain('WhatsApp: not sent: the school has no WhatsApp number.');
    expect(text()).toContain('Email: could not be sent. The password is already changed, so resend to try again.');
    expect(text()).toContain('the email was not sent');
  });

  it('never shows a password, whatever the answer holds', () => {
    open();
    confirmButton().click();
    http.expectOne({ method: 'POST', url: URL }).flush(ok(RESULT({ temporaryPassword: 'Ab3$kLm9#xQw' })));
    fixture.detectChanges();
    expect(text()).not.toContain('Ab3$kLm9#xQw');
    expect(text()).toContain('not shown here');
  });

  it("with no resends left it says so and the button stays disabled", () => {
    open({ ...PREVIEW, resendsLeftIn24Hours: 0 });
    expect(text()).toContain('already had 3 resends in the last 24 hours');
    expect(confirmButton().disabled).toBe(true);
    confirmButton().click();
    http.expectNone({ method: 'POST', url: URL });
  });

  it("shows the server's sentence for a refused resend (429) and lets the admin try again later", () => {
    open();
    confirmButton().click();
    http.expectOne({ method: 'POST', url: URL }).flush({ status: false, statusCode: 429, message: 'The welcome has already been resent 3 times for this school in the last 24 hours. Please try again later.', data: null }, { status: 429, statusText: 'x' });
    fixture.detectChanges();
    expect(text()).toContain('resent 3 times');
    expect(confirmButton().disabled).toBe(false);
  });

  it('shows a generic sentence, never technical detail, for an unexpected failure', () => {
    open();
    confirmButton().click();
    http.expectOne({ method: 'POST', url: URL }).flush({ message: 'Npgsql: connection refused' }, { status: 500, statusText: 'x' });
    fixture.detectChanges();
    expect(text()).not.toContain('Npgsql');
    expect(text()).toContain('Sorry, that did not work.');
  });

  it('a school that cannot be found shows the 404 sentence and offers no resend', () => {
    open(null);
    http.expectOne(URL).flush({ status: false, statusCode: 404, message: 'School not found.', data: null }, { status: 404, statusText: 'x' });
    fixture.detectChanges();
    expect(text()).toContain('School not found.');
    expect(confirmButton().disabled).toBe(true);
  });

  it('Done tells the page it is finished and drops the result', () => {
    open();
    let done = 0;
    fixture.componentInstance.done.subscribe(() => done++);
    confirmButton().click();
    http.expectOne({ method: 'POST', url: URL }).flush(ok(RESULT()));
    fixture.detectChanges();
    [...el().querySelectorAll('button')].find((b) => b.textContent?.includes('Done'))!.click();
    fixture.detectChanges();
    expect(done).toBe(1);
  });

  it('cannot be dismissed while it is running', () => {
    open();
    confirmButton().click();
    fixture.detectChanges();
    expect(fixture.debugElement.query((d) => d.name === 'app-modal').componentInstance.dismissible()).toBe(false);
    http.expectOne({ method: 'POST', url: URL });
  });
});
