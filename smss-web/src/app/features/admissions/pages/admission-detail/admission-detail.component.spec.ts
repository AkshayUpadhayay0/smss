import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { ToastService } from '../../../../core/services/toast.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { AdmissionDetailComponent } from './admission-detail.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const detail = {
  admissionId: 5, applicationNumber: 'ADM20260005', applicantFullName: 'Asha Verma', applicantFirstName: 'Asha', applicantLastName: 'Verma', statusName: 'APPLICATION_SUBMITTED',
  applicationDate: '2026-11-01T00:00:00', dateOfBirth: '2018-05-14', academicYearId: 7, academicYearName: '2026-27', appliedClassId: 3, appliedClassName: 'Class 1', admissionTypeId: 1, admissionTypeName: 'New Admission',
  guardianName: 'Ravi Verma', guardianRelationship: 'FATHER', guardianMobileNumber: '9876543210', aadharNumberMasked: 'XXXX XXXX 7788', createdAt: '', updatedAt: '',
};

describe('AdmissionDetailComponent: Print acknowledgement', () => {
  let http: HttpTestingController;

  function open(roles: string[]) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', schoolName: 'Delhi Public School', userType: 'Employee', roles }) });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AdmissionDetailComponent);
    fixture.componentRef.setInput('admissionId', '5');
    fixture.detectChanges();
    http.expectOne(`${API}/api/Admission/S/5`).flush(env(detail));
    fixture.detectChanges();
    return fixture;
  }
  const button = (f: { nativeElement: HTMLElement }) => f.nativeElement.querySelector('[data-action="print-slip"] button') as HTMLButtonElement | null;
  afterEach(() => { clearSessions(); vi.restoreAllMocks(); });

  it('an Admission Staff login sees the button, and it prints a slip with the school and the application, and no Aadhaar number', () => {
    const f = open(['Admission Staff']);
    const written: string[] = [];
    const fake = { document: { open: vi.fn(), write: (h: string) => written.push(h), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), onload: null as unknown };
    const opener = vi.spyOn(window, 'open').mockReturnValue(fake as unknown as Window);

    expect(button(f)).not.toBeNull();
    button(f)!.click();

    expect(opener).toHaveBeenCalledTimes(1);
    expect(written).toHaveLength(1);
    expect(written[0]).toContain('Delhi Public School');
    expect(written[0]).toContain('ADM20260005');
    expect(written[0]).toContain('Asha Verma');
    expect(written[0]).not.toContain('7788');
  });

  it('a blocked pop-up is told to the user, not swallowed', () => {
    const f = open(['Admission Staff']);
    vi.spyOn(window, 'open').mockReturnValue(null);
    button(f)!.click();
    expect(TestBed.inject(ToastService).toasts().some((t) => /blocked/i.test(t.message))).toBe(true);
  });
});
