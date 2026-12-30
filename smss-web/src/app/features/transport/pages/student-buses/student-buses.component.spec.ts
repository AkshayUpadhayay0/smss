import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { StudentBusesComponent } from './student-buses.component';

const URL = `${environment.apiUrl}/api/StudentBuses`;
const ok = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const DATA = {
  academicYearName: '2026-27',
  isClosedYear: false,
  withoutBus: 1,
  vehicles: [{ vehicleId: 1, vehicleLabel: 'Bus 1', registrationNumber: 'UK01' }],
  students: [
    { studentId: 'S1', studentName: 'Asha', areaId: 5, areaName: 'North', vehicleId: 1, vehicleLabel: 'Bus 1', areaVehicleIds: [1] },
    { studentId: 'S2', studentName: 'Ravi', areaId: 6, areaName: 'South', vehicleId: null, vehicleLabel: null, areaVehicleIds: [1] },
  ],
};

describe('StudentBusesComponent', () => {
  let fixture: ComponentFixture<StudentBusesComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const save = () => el().querySelector<HTMLButtonElement>('[data-action="save"] button');

  function open(role: string) {
    clearSessions();
    seedSession({ user: makeUser({ roles: [role] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentBusesComponent);
    fixture.detectChanges();
    http.expectOne(URL).flush(ok(DATA));
    fixture.detectChanges();
  }
  afterEach(() => http.verify());

  it('lists the students with their bus and says how many have none', () => {
    open('School Admin');
    expect(el().textContent).toContain('1 student has no bus yet');
    expect(el().textContent).toContain('Serves this area: Bus 1');
    expect(el().querySelectorAll('tbody tr')).toHaveLength(2);
    expect(save()!.disabled).toBe(true);
  });

  it('sets the bus of the ticked students only', () => {
    open('School Admin');
    el().querySelectorAll<HTMLInputElement>('tbody input')[1].click();
    const bus = [...el().querySelectorAll('select')].at(-1)!;
    bus.value = '1';
    bus.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    save()!.click();
    const req = http.expectOne({ method: 'POST', url: URL });
    expect(req.request.body).toEqual({ studentIds: ['S2'], vehicleId: 1 });
    req.flush(ok({ changed: 1 }));
    http.expectOne(URL).flush(ok(DATA));
  });

  it('the Principal only reads', () => {
    open('Principal');
    expect(el().querySelector('input[type="checkbox"]')).toBeNull();
    expect(save()).toBeNull();
  });
});
