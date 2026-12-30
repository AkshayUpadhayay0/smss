import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { DeleteSchoolDialogComponent } from './delete-school-dialog.component';

const BASE = `${environment.apiUrl}/api/superadmin/schools/sch1`;
const ok = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const PREVIEW = { schoolId: 'sch1', schoolCode: 'GV-001', schoolName: 'Green Valley', canDelete: true, blockers: [], students: 40, employees: 5, logins: 6, feePayments: 2, totalRows: 900 };

describe('DeleteSchoolDialogComponent', () => {
  let fixture: ComponentFixture<DeleteSchoolDialogComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const text = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const confirmButton = () => el().querySelector<HTMLButtonElement>('[data-action="confirm"] button');

  function open(preview: unknown = PREVIEW) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DeleteSchoolDialogComponent);
    fixture.componentRef.setInput('schoolId', 'sch1');
    fixture.componentRef.setInput('schoolName', 'Green Valley');
    fixture.detectChanges();
    http.expectOne(`${BASE}/deletion-preview`).flush(ok(preview));
    fixture.detectChanges();
  }

  function type(code: string, password = 'secret', reason = 'school has closed') {
    const fields = [...el().querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')];
    [code, password, reason].forEach((value, i) => {
      fields[i].value = value;
      fields[i].dispatchEvent(new Event('input', { bubbles: true }));
    });
    fixture.detectChanges();
  }
  afterEach(() => http.verify());

  it('shows what would be deleted and sends nothing until everything is confirmed', () => {
    open();
    expect(text()).toContain('This cannot be undone.');
    expect(text()).toContain('900');
    expect(confirmButton()!.disabled).toBe(true);
    type('WRONG-CODE');
    expect(confirmButton()!.disabled).toBe(true);
    type('gv-001', 'secret', 'no');
    expect(confirmButton()!.disabled).toBe(true);
    http.expectNone(`${BASE}/delete`);
  });

  it('deletes once and tells the list which school is gone', () => {
    open();
    let gone = '';
    fixture.componentInstance.deleted.subscribe((id) => (gone = id));
    type('GV-001');
    confirmButton()!.click();
    fixture.detectChanges();
    confirmButton()!.click(); // a second click while running does nothing
    const req = http.expectOne({ method: 'POST', url: `${BASE}/delete` });
    expect(req.request.body).toEqual({ schoolCode: 'GV-001', password: 'secret', reason: 'school has closed' });
    req.flush(ok({ schoolId: 'sch1', schoolName: 'Green Valley', rowsDeleted: 900, filesRemoved: true }));
    expect(gone).toBe('sch1');
  });

  it('a refused school shows the reason and offers no delete button', () => {
    open({ ...PREVIEW, canDelete: false, blockers: ['This school has subscription payments on record, so it cannot be deleted. Keep it Inactive.'] });
    expect(text()).toContain('subscription payments on record');
    expect(confirmButton()).toBeNull();
    expect(el().querySelector('input')).toBeNull();
  });

  it("shows the server's sentence for a wrong password and clears the field", () => {
    open();
    type('GV-001');
    confirmButton()!.click();
    http.expectOne(`${BASE}/delete`).flush({ status: false, statusCode: 400, message: 'Your password is not correct.', data: null }, { status: 400, statusText: 'x' });
    fixture.detectChanges();
    expect(text()).toContain('Your password is not correct.');
    expect(el().querySelector<HTMLInputElement>('input[type="password"]')!.value).toBe('');
    expect(confirmButton()!.disabled).toBe(true);
  });
});
