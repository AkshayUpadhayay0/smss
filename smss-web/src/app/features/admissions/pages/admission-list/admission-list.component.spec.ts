import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { YearContextService } from '../../../../core/services/year-context.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { AdmissionListComponent } from './admission-list.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const yr = (id: number, name: string, isCurrent: boolean) => ({ academicYearId: id, schoolId: 'S', yearName: name, startDate: '2026-04-01', endDate: '2027-03-31', isCurrent, statusName: 'Active', state: isCurrent ? 'CURRENT' : 'PAST', isClosed: false, usage: {}, createdAt: '', updatedAt: '' });
const app = (id: number, name: string, year: number) => ({ admissionId: id, applicationNumber: `APP${id}`, applicantFullName: name, statusName: 'APPLICATION_SUBMITTED', applicationDate: '2026-11-01', academicYearId: year, academicYearName: year === 7 ? '2026-27' : '2025-26', appliedClassId: 1, appliedClassName: 'Class 1', admissionTypeId: 1, admissionTypeName: 'New' });

describe('AdmissionListComponent follows the header viewing year', () => {
  let http: HttpTestingController;
  const listReqs = () => http.match((r) => r.url === `${API}/api/Admission/S`);

  function open(roles: string[]) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'School Id', roles }) });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AdmissionListComponent);
    fixture.detectChanges();
    return fixture;
  }
  const cmp = (f: { componentInstance: unknown }) => f.componentInstance as unknown as Record<string, any>;
  afterEach(() => { http.verify(); clearSessions(); });

  it('waits for the viewing year, then asks for that year with the explicit id; another year asks again; there is no year filter of its own', () => {
    const f = open(['School Admin']);
    expect(listReqs()).toHaveLength(0);                                        // nothing is requested for a year nobody chose yet
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env([yr(6, '2025-26', false), yr(7, '2026-27', true)])));
    TestBed.tick();
    f.detectChanges();
    const [first] = listReqs();
    expect(first.request.params.get('academicYearId')).toBe('7');
    first.flush(env([app(1, 'Asha', 7)]));
    TestBed.inject(YearContextService).select('6');
    TestBed.tick();
    const [second] = listReqs();
    expect(second.request.params.get('academicYearId')).toBe('6');
    second.flush(env([app(2, 'Bela', 6)]));
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Bela');
    expect(f.nativeElement.querySelector('[data-year-note]')?.textContent).toContain('2025-26');
    expect(f.nativeElement.querySelector('thead')?.textContent).toContain('Year');

    cmp(f)['yearScopeControl'].setValue('all');
    const [all] = listReqs();
    expect(all.request.params.has('academicYearId')).toBe(false);
    all.flush(env([app(1, 'Asha', 7), app(2, 'Bela', 6)]));
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-year-note]')?.textContent).toContain('all years');
    expect(f.nativeElement.querySelector('tbody')?.textContent).toContain('2026-27');
    expect(f.nativeElement.querySelector('tbody')?.textContent).toContain('2025-26');
  });

  it('a role without the selector (Admission Staff) follows the current year, and can choose All years', () => {
    const f = open(['Admission Staff']);
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env([yr(6, '2025-26', false), yr(7, '2026-27', true)])));
    TestBed.tick();
    const [current] = listReqs();
    expect(current.request.params.get('academicYearId')).toBe('7');
    current.flush(env([]));
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('No applications for 2026-27');

    cmp(f)['yearScopeControl'].setValue('all');
    const [all] = listReqs();
    expect(all.request.params.has('academicYearId')).toBe(false);
    all.flush(env([app(1, 'Asha', 7), app(2, 'Bela', 6)]));
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Asha');
    expect(f.nativeElement.textContent).toContain('Bela');
  });
  it('Admission Staff can pick another year on the list itself, and come back to the current one', () => {
    const f = open(['Admission Staff']);
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env([yr(6, '2025-26', false), yr(7, '2026-27', true), yr(8, '2027-28', false)])));
    TestBed.tick();
    listReqs()[0].flush(env([]));
    expect(cmp(f)['yearScopeOptions']().map((o: { value: string }) => o.value)).toEqual(['', '6', '8', 'all']);

    cmp(f)['yearScopeControl'].setValue('8');
    const [next] = listReqs();
    expect(next.request.params.get('academicYearId')).toBe('8');
    next.flush(env([]));
    f.detectChanges();
    expect(f.nativeElement.querySelector('[data-year-note]')?.textContent).toContain('2027-28');
    expect(f.nativeElement.textContent).toContain('No applications for 2027-28');

    cmp(f)['yearScopeControl'].setValue('');
    const [back] = listReqs();
    expect(back.request.params.get('academicYearId')).toBe('7');
    back.flush(env([]));
  });

  it('Export CSV (Admission Staff): disabled with nothing to export; otherwise downloads every application the filters show, not just the visible page', async () => {
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b: Blob | MediaSource) => { blobs.push(b as Blob); return 'blob:x'; });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { downloads.push(this.download); });
    const readBlob = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsText(b); });

    const f = open(['Admission Staff']);
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env([yr(6, '2025-26', false), yr(7, '2026-27', true)])));
    TestBed.tick();
    listReqs()[0].flush(env([]));
    f.detectChanges();
    const button = () => f.nativeElement.querySelector('[data-action="export-csv"] button') as HTMLButtonElement;
    expect(button().disabled).toBe(true);

    cmp(f)['yearScopeControl'].setValue('all');
    const twelve = Array.from({ length: 12 }, (_, i) => app(i + 1, `Student ${i + 1}`, i % 2 ? 6 : 7));
    twelve[3] = { ...twelve[3], statusName: 'ADMITTED' } as never;
    listReqs()[0].flush(env(twelve));
    f.detectChanges();
    expect(cmp(f)['pageRows']()).toHaveLength(10);              // the table shows one page of 10 ...
    expect(button().disabled).toBe(false);

    button().click();
    expect(downloads).toEqual(['admissions-all-years.csv']);
    const all = (await readBlob(blobs[0])).replace(/^\ufeff/, '').split('\r\n');
    expect(all).toHaveLength(1 + 12);                           // ... the export has all 12 (+ header)
    expect(all[0]).toContain('"Application number"');
    expect(all.some((l) => l.includes('"Student 4"') && l.includes('"Confirmed"'))).toBe(true);

    cmp(f)['statusControl'].setValue('ADMITTED');               // a filter narrows the export too
    f.detectChanges();
    button().click();
    const only = (await readBlob(blobs[1])).replace(/^\ufeff/, '').split('\r\n');
    expect(only).toHaveLength(1 + 1);
    expect(only[1]).toContain('"Student 4"');
    vi.restoreAllMocks();
  });

  it('a role with the header selector keeps only its viewing year and All years on the list', () => {
    const f = open(['School Admin']);
    http.match(`${API}/api/AcademicYear`).forEach((r) => r.flush(env([yr(6, '2025-26', false), yr(7, '2026-27', true)])));
    TestBed.tick();
    listReqs()[0].flush(env([]));
    expect(cmp(f)['yearScopeOptions']().map((o: { value: string }) => o.value)).toEqual(['', 'all']);
  });
});
