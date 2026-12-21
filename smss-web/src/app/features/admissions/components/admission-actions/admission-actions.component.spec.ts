import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { Admission, AdmissionStatus } from '../../models/admission.model';
import { AdmissionActionsComponent } from './admission-actions.component';

const API = environment.apiUrl;
const env = <T>(data: T, statusCode = 200) => ({ status: true, statusCode, message: 'ok', data });
const app = (statusName: AdmissionStatus): Admission => ({
  admissionId: 7, applicationNumber: 'ADM20260007', applicantFullName: 'Anil Applicant', statusName, applicationDate: '2026-10-20', academicYearId: 6, academicYearName: '2026-27',
  appliedClassId: 3, appliedClassName: 'Class 1', admissionTypeId: 1, admissionTypeName: 'New Admission',
});

describe('AdmissionActionsComponent: who sees which action', () => {
  let fixture: ComponentFixture<AdmissionActionsComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const labels = () => [...el().querySelectorAll('app-button button')].map((b) => b.textContent?.trim().replace(/\s+/g, ' '));
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>;

  function open(role: string, status: AdmissionStatus) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Employee', roles: [role] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdmissionActionsComponent);
    fixture.componentRef.setInput('admission', app(status));
    fixture.detectChanges();
  }
  afterEach(() => {
    http.verify();
    clearSessions();
  });

  it.each(['School Admin', 'Principal', 'Admission Staff'])('%s: an added application offers Confirm, Reject and Withdraw (all three roles may decide)', (role) => {
    open(role, 'APPLICATION_SUBMITTED');
    expect(labels()).toEqual(['Confirm application', 'Reject', 'Withdraw']);
  });

  it('a confirmed, rejected or withdrawn application offers nothing', () => {
    for (const status of ['REJECTED', 'ADMITTED', 'CANCELLED'] as AdmissionStatus[]) {
      TestBed.resetTestingModule();
      open('School Admin', status);
      expect(labels()).toEqual([]);
      http.verify();
    }
  });

  it('there is no review or approve step any more', () => {
    open('Principal', 'APPLICATION_SUBMITTED');
    expect(labels().join(' ')).not.toMatch(/Review|Approve/);
    expect(cmp()['dialogTitle']()).toBe('');
  });

  it('Reject needs a reason: an empty one is not sent', () => {
    open('Principal', 'APPLICATION_SUBMITTED');
    cmp()['run']('reject');
    cmp()['submitDialog']();
    http.expectNone(`${API}/api/Admission/S/7/reject`);
    expect(cmp()['remarksError']()).toContain('reason is required');
    cmp()['remarks'].setValue('Over the age limit');
    cmp()['submitDialog']();
    const post = http.expectOne(`${API}/api/Admission/S/7/reject`);
    expect(post.request.body).toEqual({ remarks: 'Over the age limit' });
    post.flush(env(app('REJECTED')));
  });

  it('Withdraw posts to cancel with the remarks', () => {
    open('Admission Staff', 'APPLICATION_SUBMITTED');
    cmp()['run']('cancel');
    cmp()['remarks'].setValue('Family moved');
    cmp()['submitDialog']();
    const post = http.expectOne(`${API}/api/Admission/S/7/cancel`);
    expect(post.request.body).toEqual({ remarks: 'Family moved' });
    post.flush(env(app('CANCELLED')));
  });
});

describe('AdmissionActionsComponent: the sections offered for confirming', () => {
  it("asks only for the application year's sections and says when that year offers none for the class", () => {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Employee', roles: ['Admission Staff'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AdmissionActionsComponent);
    fixture.componentRef.setInput('admission', app('APPLICATION_SUBMITTED'));
    fixture.detectChanges();
    (fixture.componentInstance as unknown as Record<string, any>)['run']('confirm');
    const req = http.expectOne((r) => r.url === `${API}/api/Sections`);
    expect(req.request.params.get('academicYearId')).toBe('6');
    req.flush(env([]));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No section of Class 1 is offered in 2026-27 yet');
    for (const other of http.match(() => true)) other.flush(env([]));
    clearSessions();
  });
});

describe('AdmissionActionsComponent: siblings and concessions on the Fee Configuration step', () => {
  const concession = (id: number, name: string, code: string) => ({ concessionId: id, schoolId: 'S', concessionName: name, concessionCode: code, concessionType: 'PERCENTAGE', value: 10, applicableFeeTypeId: 5, applicableFeeTypeName: 'Tuition Fee', isActive: true, statusName: 'Active', createdAt: '', updatedAt: '' });

  it('shows the sibling, pre-ticks the sibling concession, and sends the ticked concessions with the confirmation', () => {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'Employee', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AdmissionActionsComponent);
    fixture.componentRef.setInput('admission', app('APPLICATION_SUBMITTED'));
    fixture.detectChanges();
    const cmp = fixture.componentInstance as unknown as Record<string, any>;
    cmp['run']('confirm');
    http.expectOne((r) => r.url === `${API}/api/Sections`).flush(env([{ sectionId: 11, classId: 3, className: 'Class 1', sectionName: 'A', statusName: 'Active' }]));
    http.expectOne(`${API}/api/Admission/S/7`).flush(env({ ...app('APPLICATION_SUBMITTED'), siblings: [{ studentId: 'AUS001ST001', studentName: 'Ankit', className: 'LKG', sectionName: 'A' }] }));
    http.expectOne(`${API}/api/FeeConcession`).flush(env([concession(1, 'Sibling Discount', 'SIBLING'), concession(2, 'Staff Child', 'STAFF')]));
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Sibling in this school');
    expect(text).toContain('Ankit (LKG – A)');
    expect([...cmp['chosenConcessions']()]).toEqual([1]);   // the sibling discount starts ticked, the other is offered but not ticked

    cmp['toggleConcession'](2, true);
    cmp['sectionControl'].setValue('11');
    cmp['submitDialog']();
    const post = http.expectOne((r) => r.url.endsWith('/confirm'));
    expect(post.request.body.concessionIds).toEqual([1, 2]);
    post.flush(env(app('ADMITTED')));
    for (const other of http.match(() => true)) other.flush(env([]));
    clearSessions();
  });
});
