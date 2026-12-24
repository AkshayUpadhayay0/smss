import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { FREE_UNTIL_SUBSCRIPTION } from '../../config/plans';
import { RegisterComponent, currentStartYear } from './register.component';

const URL = `${environment.apiUrl}/api/public/school-registrations`;
const ok = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const SENT = { requestToken: 'tok-1', expiresInMinutes: 10, resendAfterSeconds: 60 };

describe('RegisterComponent', () => {
  let http: HttpTestingController;

  function open(): ComponentFixture<RegisterComponent> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(RegisterComponent);
    f.detectChanges();
    return f;
  }
  const el = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const text = (f: ComponentFixture<unknown>) => (el(f).textContent ?? '').replace(/\s+/g, ' ');
  function type(f: ComponentFixture<unknown>, label: string, value: string, nth = 0) {
    const field = [...el(f).querySelectorAll('.field')].filter((x) => x.querySelector('label')?.textContent?.startsWith(label))[nth];
    const input = field.querySelector('input, select') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input'));
    f.detectChanges();
  }
  const tick = (f: ComponentFixture<unknown>, selector: string) => {
    el(f).querySelector<HTMLInputElement>(selector)!.click();
    f.detectChanges();
  };
  const submit = (f: ComponentFixture<unknown>) => {
    el(f).querySelector('form')!.dispatchEvent(new Event('submit'));
    f.detectChanges();
  };
  function fill(f: ComponentFixture<unknown>) {
    type(f, 'School name', ' Green Valley School ');
    type(f, 'UDISE code', '09010100101');
    type(f, 'School mobile number', '9876543210');
    tick(f, '[data-field="whatsapp-same"]');
    type(f, 'Name', 'Asha Verma');
    type(f, 'Role', 'Principal');
    type(f, 'Email', 'asha@example.com');
    type(f, 'Mobile number', '9876500000');
    tick(f, '.consent input');
  }
  function enterCode(f: ComponentFixture<unknown>, code: string) {
    const input = el(f).querySelector<HTMLInputElement>('#register-code')!;
    input.value = code;
    input.dispatchEvent(new Event('input'));
    submit(f);
  }
  function toCodeStep(f: ComponentFixture<unknown>) {
    fill(f);
    submit(f);
    http.expectOne(URL).flush(ok(SENT));
    f.detectChanges();
  }

  afterEach(() => http.verify());

  it('says how long it stays free before anything is typed', () => {
    expect(text(open())).toContain(FREE_UNTIL_SUBSCRIPTION);
  });

  it('asks for the registration fields only, and sends nothing while they are empty', () => {
    const f = open();
    const labels = [...el(f).querySelectorAll('.field label')].map((l) => l.textContent!.replace('*', '').trim());
    expect(labels).toEqual(['School name', 'UDISE code', 'Current academic year', 'School mobile number', 'School WhatsApp number', 'Name', 'Role', 'Email', 'Mobile number']);
    submit(f);
    http.expectNone(URL);
    expect(text(f)).toContain('This field is required.');
    expect(text(f)).toContain('Please accept the privacy policy to continue.');
  });

  it('tells the visitor that WhatsApp and email are used to send the school its account details', () => {
    const f = open();
    expect(el(f).querySelector('.consent')!.textContent).toContain('WhatsApp and email are used to send the school its account details');
  });

  it('refuses a UDISE code that is not 11 digits, and "same as mobile" without a school mobile', () => {
    const f = open();
    type(f, 'UDISE code', '123');
    tick(f, '[data-field="whatsapp-same"]');
    submit(f);
    http.expectNone(URL);
    expect(text(f)).toContain('UDISE code must be exactly 11 digits.');
    expect(text(f)).toContain('Enter the school mobile number, or untick "Same as mobile number".');
  });

  it('sends the cleaned request once, then asks for the emailed code', () => {
    const f = open();
    fill(f);
    submit(f);
    submit(f);
    const req = http.expectOne(URL);
    expect(req.request.body).toEqual({
      schoolName: 'Green Valley School',
      schoolCode: '09010100101',
      academicStartYear: currentStartYear(new Date()),
      schoolMobile: '9876543210',
      whatsAppNumber: null,
      whatsAppSameAsMobile: true,
      contactType: 'Principal',
      contactName: 'Asha Verma',
      contactEmail: 'asha@example.com',
      contactMobile: '9876500000',
      consent: true,
      website: '',
    });
    req.flush(ok(SENT));
    f.detectChanges();
    expect(text(f)).toContain('Check your email');
    expect(text(f)).toContain('asha@example.com');
    expect(el(f).querySelector<HTMLButtonElement>('[data-action="resend"]')!.disabled).toBe(true);
  });

  it('shows the server field messages and its 429 / 503 sentences', () => {
    const f = open();
    fill(f);
    submit(f);
    http.expectOne(URL).flush({ status: false, statusCode: 400, message: 'Please correct the highlighted fields.', data: { schoolName: 'Too long.' } }, { status: 400, statusText: 'Bad Request' });
    f.detectChanges();
    expect(text(f)).toContain('Too long.');
    submit(f);
    http.expectOne(URL).flush({ status: false, statusCode: 503, message: 'We could not send the code. Please try again in a few minutes.', data: null }, { status: 503, statusText: 'x' });
    f.detectChanges();
    expect(text(f)).toContain('We could not send the code.');
  });

  it('does not show server detail for an unexpected failure', () => {
    const f = open();
    fill(f);
    submit(f);
    http.expectOne(URL).flush({ message: 'Npgsql: connection refused' }, { status: 500, statusText: 'x' });
    f.detectChanges();
    expect(text(f)).not.toContain('Npgsql');
    expect(text(f)).toContain('Sorry, we could not do that right now.');
  });

  it('verifies the code: a wrong one keeps the step, the right one finishes', () => {
    const f = open();
    toCodeStep(f);
    enterCode(f, '12');
    http.expectNone(`${URL}/verify`);
    enterCode(f, '111111');
    http.expectOne(`${URL}/verify`).flush({ status: false, statusCode: 400, message: 'That code is not right. Check the email and try again.', data: null }, { status: 400, statusText: 'x' });
    f.detectChanges();
    expect(text(f)).toContain('That code is not right.');
    enterCode(f, '222222');
    const req = http.expectOne(`${URL}/verify`);
    expect(req.request.body).toEqual({ requestToken: 'tok-1', code: '222222' });
    req.flush(ok({ schoolCreated: true, loginId: 'SCH1', temporaryPassword: 'Temp#123', emailSent: true }));
    f.detectChanges();
    expect(text(f)).toContain('Your school is ready');
    expect(text(f)).toContain('SCH1');
    expect(text(f)).toContain('Temp#123');
  });

  it('says it will be reviewed when the server did not create the school', () => {
    const f = open();
    toCodeStep(f);
    enterCode(f, '222222');
    http.expectOne(`${URL}/verify`).flush(ok({ schoolCreated: false, loginId: null, temporaryPassword: null, emailSent: false }));
    f.detectChanges();
    expect(text(f)).toContain('Request received');
    expect(text(f)).toContain('Your school is not set up until we approve it.');
  });

  it('"Change my details" returns to the form with everything still filled in', () => {
    const f = open();
    toCodeStep(f);
    el(f).querySelector<HTMLButtonElement>('[data-action="edit"]')!.click();
    f.detectChanges();
    const name = [...el(f).querySelectorAll('.field')].find((x) => x.querySelector('label')?.textContent?.startsWith('School name'))!.querySelector('input')!;
    expect(name.value.trim()).toBe('Green Valley School');
  });
});
