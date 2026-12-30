import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { seedSession, makeUser } from '../../../../core/testing/auth-test-utils';
import { API, envelope, flushLookups, makeSchool, setupHttp } from '../../testing/school-test-utils';
import { SchoolListComponent } from './school-list.component';

describe('SchoolListComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<SchoolListComponent>;
  let confirm: ConfirmDialogService;

  const el = () => fixture.nativeElement as HTMLElement;
  const bodyRows = () => [...el().querySelectorAll('tbody tr')];
  const button = (label: string) => [...el().querySelectorAll('button')].find((b) => b.textContent?.includes(label));

  beforeEach(() => {
    http = setupHttp();
    confirm = TestBed.inject(ConfirmDialogService);
    fixture = TestBed.createComponent(SchoolListComponent);
    fixture.detectChanges();

    flushLookups(http); // general-status lookup
    http.expectOne(`${API}/api/SchoolRegistration/schools`).flush(
      envelope([
        makeSchool({ schoolId: 's1', schoolCode: 'AAA-1', schoolName: 'Alpha School', email: 'alpha@x.com', schoolStatusId: 1, logoUrl: '/uploads/AAA-1/logo/logo_1.png' }),
        makeSchool({ schoolId: 's2', schoolCode: 'BBB-2', schoolName: 'Beta School', email: null, mobileNumber: '9000000001', schoolStatusId: 2 }),
        makeSchool({ schoolId: 's3', schoolCode: 'CCC-3', schoolName: 'Gamma Academy', email: 'gamma@x.com', schoolStatusId: 1 }),
      ]),
    );
    fixture.detectChanges();
  });
  afterEach(() => http.verify());

  it('offers permanent delete for an Inactive school only', () => {
    const offered = bodyRows().map((r) => !!r.querySelector('[data-action="delete-school"]'));
    expect(offered).toEqual([false, true, false]);
  });

  it('lists schools with the status resolved from schoolStatusId (never the raw number)', () => {
    expect(bodyRows()).toHaveLength(3);
    const pills = [...el().querySelectorAll('.pill')].map((p) => p.textContent?.trim()).filter((t) => t !== 'Yes' && t !== 'No'); // the "On website" badge is Yes / No
    expect(pills).toEqual(['Active', 'Inactive', 'Active']);
    expect([...el().querySelectorAll('tbody tr')].every((r) => ['Yes', 'No'].includes([...r.querySelectorAll('.pill')].at(-1)?.textContent?.trim() ?? ''))).toBe(true);
    expect(el().textContent).toContain('3 records');
  });

  it('shows the logo in its small avatar, and the initials for a school without one', () => {
    const avatars = bodyRows().map((r) => r.querySelector('.avatar') as HTMLElement);
    expect(avatars[0].querySelector('img')!.getAttribute('src')).toBe(`${API}/uploads/AAA-1/logo/logo_1.png`);
    expect(avatars[1].querySelector('img')).toBeNull();
    expect(avatars[1].textContent?.trim()).toBe('BS');
  });

  it('the avatar column is not searched (a logo path never makes every row match)', () => {
    const input = el().querySelector<HTMLInputElement>('input[type="text"]')!;
    input.value = 'uploads';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(el().textContent).toContain('No schools match your search.');
  });

  it('filters client-side across visible columns', () => {
    const input = el().querySelector<HTMLInputElement>('input[type="text"]')!;
    input.value = 'gamma';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(bodyRows()).toHaveLength(1);
    expect(bodyRows()[0].textContent).toContain('Gamma Academy');

    input.value = 'inactive'; // matches the Status column
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(bodyRows()).toHaveLength(1);
    expect(bodyRows()[0].textContent).toContain('Beta School');

    input.value = 'zzz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(el().textContent).toContain('No schools match your search.');
  });

  it('sorts when a sortable header is clicked', () => {
    const header = [...el().querySelectorAll('th button.sort')].find((b) => b.textContent?.includes('School Name')) as HTMLButtonElement;
    header.click();
    fixture.detectChanges();
    expect(bodyRows()[0].textContent).toContain('Alpha School');
    header.click();
    fixture.detectChanges();
    expect(bodyRows()[0].textContent).toContain('Gamma Academy');
  });

  it('shows Deactivate for active rows and Activate for inactive rows', () => {
    const labels = bodyRows().map((r) => (r.textContent?.includes('Deactivate') ? 'Deactivate' : r.textContent?.includes('Activate') ? 'Activate' : ''));
    expect(labels).toEqual(['Deactivate', 'Activate', 'Deactivate']);
  });

  it('has a Reset School Admin password action per row, disabled for an Inactive school', () => {
    const buttons = [...el().querySelectorAll<HTMLButtonElement>('app-button[aria-label="Reset School Admin password"] button')];
    expect(buttons).toHaveLength(3);
    expect(buttons.map((b) => b.disabled)).toEqual([false, true, false]);
  });

  it("opens the reset dialog for the school's login (its school id) and sends nothing until confirmed", () => {
    el().querySelectorAll<HTMLButtonElement>('app-button[aria-label="Reset School Admin password"] button')[0].click();
    fixture.detectChanges();
    expect(el().querySelector('app-reset-password-dialog')).not.toBeNull();
    expect(el().textContent).toContain('Alpha School');
    http.expectNone(`${API}/api/PasswordReset`);
  });

  it('has a Resend welcome action per row, disabled for an Inactive school', () => {
    const buttons = [...el().querySelectorAll<HTMLButtonElement>('app-button[aria-label="Resend welcome"] button')];
    expect(buttons).toHaveLength(3);
    expect(buttons.map((b) => b.disabled)).toEqual([false, true, false]);
  });

  it('opens the resend dialog for that school, reads the masked targets, and sends nothing until confirmed', () => {
    el().querySelectorAll<HTMLButtonElement>('app-button[aria-label="Resend welcome"] button')[0].click();
    fixture.detectChanges();
    expect(el().querySelector('app-resend-welcome-dialog')).not.toBeNull();
    const preview = http.expectOne(`${API}/api/Schools/s1/resend-welcome`);
    expect(preview.request.method).toBe('GET');
    preview.flush(envelope({ schoolId: 's1', schoolName: 'Alpha School', maskedEmail: 'a***@x.com', maskedWhatsApp: '+91******3210', resendsLeftIn24Hours: 3, maxResendsPer24Hours: 3 }));
    fixture.detectChanges();
    expect(el().textContent).toContain('a***@x.com');
    http.expectNone({ method: 'POST', url: `${API}/api/Schools/s1/resend-welcome` });
  });

  it('asks for confirmation, then toggles status and updates the row', async () => {
    vi.spyOn(confirm, 'confirm').mockResolvedValue(true);
    ([...bodyRows()[0].querySelectorAll('button')].find((b) => b.textContent?.includes('Deactivate')) as HTMLButtonElement).click();
    await fixture.whenStable();

    const req = http.expectOne(`${API}/api/SchoolRegistration/schools/s1/toggle-status`);
    expect(req.request.method).toBe('POST');
    req.flush(envelope(makeSchool({ schoolId: 's1', schoolCode: 'AAA-1', schoolName: 'Alpha School', schoolStatusId: 2 })));
    fixture.detectChanges();

    expect(bodyRows()[0].querySelector('.pill')?.textContent?.trim()).toBe('Inactive');
    expect(bodyRows()[0].textContent).toContain('Activate');
  });

  it('a normal Super Admin session has no platform row: every row keeps its edit, reset and status actions', () => {
    expect(el().querySelectorAll('app-button[aria-label="Edit school"]')).toHaveLength(3);
    expect(el().querySelector('.platform-note')).toBeNull();
  });

  it('does nothing when the confirmation is cancelled', async () => {
    vi.spyOn(confirm, 'confirm').mockResolvedValue(false);
    ([...bodyRows()[0].querySelectorAll('button')].find((b) => b.textContent?.includes('Deactivate')) as HTMLButtonElement).click();
    await fixture.whenStable();
    http.expectNone((r) => r.url.includes('toggle-status'));
    expect(button('Deactivate')).toBeTruthy();
  });
});

describe('SchoolListComponent: the platform school row', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<SchoolListComponent>;
  const el = () => fixture.nativeElement as HTMLElement;
  const rowOf = (name: string) => [...el().querySelectorAll('tbody tr')].find((r) => r.textContent?.includes(name))!;

  beforeEach(() => {
    sessionStorage.clear();
    seedSession({ user: makeUser({ schoolId: 'SUAD0000001' }) }); // the Super Admin's own school
    http = setupHttp();
    fixture = TestBed.createComponent(SchoolListComponent);
    fixture.detectChanges();
    flushLookups(http);
    http.expectOne(`${API}/api/SchoolRegistration/schools`).flush(
      envelope([
        makeSchool({ schoolId: 'SUAD0000001', schoolCode: 'SUAD01', schoolName: 'SMSS Admin', schoolStatusId: 1 }),
        makeSchool({ schoolId: 's1', schoolCode: 'AAA-1', schoolName: 'Alpha School', schoolStatusId: 1 }),
      ]),
    );
    fixture.detectChanges();
  });
  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('offers no Edit, Reset password or Deactivate for the platform school, only a note; it can still be viewed', () => {
    const platform = rowOf('SMSS Admin');
    expect(platform.querySelector('app-button[aria-label="Edit school"]')).toBeNull();
    expect(platform.querySelector('app-button[aria-label="Reset School Admin password"]')).toBeNull();
    expect(platform.querySelector('app-button[aria-label="Resend welcome"]')).toBeNull();
    expect(platform.textContent).not.toContain('Deactivate');
    expect(platform.textContent).not.toContain('Activate');
    expect(platform.querySelector('.platform-note')).not.toBeNull();
    expect(platform.querySelector('app-button[aria-label="View school"]')).not.toBeNull();
  });

  it('every other school keeps all its actions', () => {
    const other = rowOf('Alpha School');
    expect(other.querySelector('app-button[aria-label="Edit school"]')).not.toBeNull();
    expect(other.querySelector('app-button[aria-label="Reset School Admin password"]')).not.toBeNull();
    expect(other.textContent).toContain('Deactivate');
    expect(other.querySelector('.platform-note')).toBeNull();
  });
});
