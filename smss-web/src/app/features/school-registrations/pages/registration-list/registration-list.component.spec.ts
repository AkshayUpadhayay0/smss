import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { RegistrationListComponent } from './registration-list.component';

const BASE = `${environment.apiUrl}/api/superadmin/school-registrations`;
const ok = <T>(data: T, status = 200) => ({ status: true, statusCode: status, message: 'ok', data });

const ITEM = {
  requestId: 7, status: 'PENDING', schoolName: 'Green Valley School', schoolCode: '09010100101', contactName: 'Asha Verma', contactEmail: 'asha@example.com',
  contactMobile: '9876500000', createdAt: '2026-12-11T05:00:00Z', warnings: ['This mobile number is already on a registered school.'],
};
const DETAIL = {
  ...ITEM, academicStartYear: 2026, schoolMobile: '9876543210', whatsAppNumber: '+919876543210', contactType: 'Principal', emailVerifiedAt: '2026-12-11T05:01:00Z',
  ipAddress: '203.0.113.5', decidedAt: null, decidedBy: null, rejectReason: null, createdSchoolId: null,
};

describe('RegistrationListComponent', () => {
  let http: HttpTestingController;
  let confirm: ConfirmDialogService;
  let f: ComponentFixture<RegistrationListComponent>;

  const el = () => f.nativeElement as HTMLElement;
  const text = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const click = (selector: string) => {
    const host = el().querySelector(selector)!;
    (host.querySelector('button') ?? (host as HTMLButtonElement)).click();
    f.detectChanges();
  };
  const list = () => http.expectOne((r) => r.url === BASE);
  const summary = (pending: number) => http.expectOne(`${BASE}/summary`).flush(ok({ pending }));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    confirm = TestBed.inject(ConfirmDialogService);
    f = TestBed.createComponent(RegistrationListComponent);
    f.detectChanges();
    const first = list();
    expect(first.request.params.get('status')).toBe('PENDING');
    first.flush(ok({ items: [ITEM], total: 1, page: 1, pageSize: 10 }));
    f.detectChanges();
  });
  afterEach(() => http.verify());

  function openDialog() {
    click('app-button[aria-label="View request"]');
    http.expectOne(`${BASE}/7`).flush(ok(DETAIL));
    f.detectChanges();
  }

  it('lists the waiting requests with what to check', () => {
    expect(text()).toContain('Green Valley School');
    expect(text()).toContain('This mobile number is already on a registered school.');
  });

  it('the reject view says the reason is emailed to the applicant, and sends it', () => {
    openDialog();
    click('app-button[data-action="reject"]');
    expect(el().querySelector('[data-note="reject"]')!.textContent!.replace(/\s+/g, ' ')).toContain('The reason is emailed to the applicant at asha@example.com');
    const box = el().querySelector('textarea')!;
    box.value = '  We could not confirm the UDISE code.  ';
    box.dispatchEvent(new Event('input'));
    click('app-button[data-action="confirm-reject"]');
    const req = http.expectOne(`${BASE}/7/reject`);
    expect(req.request.body).toEqual({ reason: 'We could not confirm the UDISE code.' });
    req.flush(ok({ emailSent: true }));
    summary(0);
    list().flush(ok({ items: [], total: 0, page: 1, pageSize: 10 }));
    f.detectChanges();
    expect(el().querySelector('app-registration-detail-dialog')).toBeNull();
  });

  it('approve asks first, then shows the one-time password and where to add the address', async () => {
    openDialog();
    click('app-button[data-action="approve"]');
    expect(confirm.state()!.message).toContain('This mobile number is already on a registered school.');
    http.expectNone(`${BASE}/7/approve`);
    confirm.resolve(true);
    await Promise.resolve();
    http.expectOne(`${BASE}/7/approve`).flush(
      ok({ school: { schoolId: 'GREE261211001', schoolName: 'Green Valley School', schoolCode: '09010100101' }, loginId: 'GREE261211001', temporaryPassword: 'Tmp#12345', emailSent: true, emailSentTo: 'asha@example.com', warnings: [] }, 201),
    );
    summary(0);
    list().flush(ok({ items: [], total: 0, page: 1, pageSize: 10 }));
    f.detectChanges();
    expect(text()).toContain('Tmp#12345');
    expect(el().querySelector('.next a')!.getAttribute('href')).toBe('/schools/GREE261211001/edit');
  });

  it('cancelling the confirmation creates nothing', async () => {
    openDialog();
    click('app-button[data-action="approve"]');
    confirm.resolve(false);
    await Promise.resolve();
    http.expectNone(`${BASE}/7/approve`);
  });

  it('an approval the server refuses reloads the request and the list', async () => {
    openDialog();
    click('app-button[data-action="approve"]');
    confirm.resolve(true);
    await Promise.resolve();
    http.expectOne(`${BASE}/7/approve`).flush({ status: false, statusCode: 409, message: 'Already decided', data: null }, { status: 409, statusText: 'x' });
    summary(0);
    list().flush(ok({ items: [], total: 0, page: 1, pageSize: 10 }));
    http.expectOne(`${BASE}/7`).flush(ok({ ...DETAIL, status: 'REJECTED', decidedAt: '2026-12-11T06:00:00Z' }));
    f.detectChanges();
    expect(el().querySelector('[data-action="approve"]')).toBeNull();
  });
});
