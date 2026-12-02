import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { AcademicYear } from '../../models/academic-year.model';
import { AcademicYearFormModalComponent } from './academic-year-form-modal.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const year = (extra: Partial<AcademicYear> = {}): AcademicYear => ({
  academicYearId: 9, schoolId: 'S', yearName: '2026-2027', startDate: '2026-04-01', endDate: '2027-03-31', isCurrent: false, statusName: 'Active', createdAt: '', updatedAt: '',
  state: 'PAST', isClosed: false, usage: {} as AcademicYear['usage'], ...extra,
});

describe('AcademicYearFormModalComponent (the name comes from the dates)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AcademicYearFormModalComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  function open(existing: AcademicYear | null = null) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AcademicYearFormModalComponent);
    fixture.componentRef.setInput('year', existing);
    fixture.detectChanges();
  }
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };
  const dates = () => [...el().querySelectorAll<HTMLInputElement>('input[type="date"]')];
  const press = (label: string) => [...el().querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!.click();

  afterEach(() => http.verify());

  it('has no year-name box: the name is shown, generated from the dates', () => {
    open();
    expect(el().querySelectorAll('input:not([type="date"])')).toHaveLength(0);
    const [start, end] = dates();
    type(start, '2026-04-01');
    type(end, '2027-03-31');
    expect(el().querySelector('[data-year="name"]')!.textContent).toContain('2026-27');
  });

  it('a January to December year is named with one year', () => {
    open();
    const [start, end] = dates();
    type(start, '2027-01-01');
    type(end, '2027-12-31');
    expect(el().querySelector('[data-year="name"]')!.textContent).toContain('2027');
    expect(el().querySelector('[data-year="name"]')!.textContent).not.toContain('2027-28');
  });

  it('create sends the generated name with the dates', () => {
    open();
    const [start, end] = dates();
    type(start, '2027-04-01');
    type(end, '2028-03-31');
    press('Create');
    const req = http.expectOne(`${API}/api/AcademicYear`);
    expect(req.request.body).toEqual({ yearName: '2027-28', startDate: '2027-04-01', endDate: '2028-03-31' });
    req.flush(env(year({ yearName: '2027-28' })), { status: 201, statusText: 'Created' });
  });

  it('editing an old long-form name sends the corrected name, so the server accepts it', () => {
    open(year({ yearName: '2026-2027' }));
    press('Update');
    const req = http.expectOne(`${API}/api/AcademicYear/9`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.yearName).toBe('2026-27');
    req.flush(env(year({ yearName: '2026-27' })));
  });

  it('dates across more than two calendar years are refused before anything is sent', () => {
    open();
    const [start, end] = dates();
    type(start, '2026-01-01');
    type(end, '2028-06-01');
    expect(el().textContent).toContain('at most two calendar years');
    press('Create');
    http.expectNone(`${API}/api/AcademicYear`);
  });
});
