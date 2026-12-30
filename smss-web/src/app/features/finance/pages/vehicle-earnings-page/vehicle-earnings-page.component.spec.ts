import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { featuresForUrl } from '../../../../core/config/features';
import { ROLES, canAccess } from '../../../../core/config/route-roles';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { vehicleEarningsCsv } from '../../utils/finance-report-csv';
import { VehicleEarningsPageComponent } from './vehicle-earnings-page.component';

const URL = `${environment.apiUrl}/api/SchoolFinance/reports/vehicle-earnings`;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const figures = { students: 2, billed: 1900, collected: 1200, expenses: 350, driverSalary: 600, profit: 250 };
const REPORT = {
  label: 'April 2026', from: '2026-04-01', to: '2026-04-30', total: figures, months: [{ ...figures, month: '2026-04-01' }],
  rows: [{ ...figures, vehicleId: 5, vehicleName: 'Bus 1 (UP32)' }, { ...figures, vehicleId: null, vehicleName: 'Not assigned to a vehicle' }],
};
const DETAILS = {
  vehicleId: null, vehicleName: 'Not assigned to a vehicle', label: 'April 2026', students: [{ studentId: 'S1', name: 'Asha', billed: 700, collected: 0 }],
  expenses: [], driverPay: [{ employeeId: 'E1', name: 'Ramesh', month: '2026-04-01', amount: 600 }],
};

describe('VehicleEarningsPageComponent', () => {
  let fixture: ComponentFixture<VehicleEarningsPageComponent>;
  let http: HttpTestingController;
  const el = () => fixture.nativeElement as HTMLElement;
  const report = () => http.expectOne((r) => r.url === URL);

  function open() {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['Accountant'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(VehicleEarningsPageComponent);
    fixture.detectChanges();
  }
  afterEach(() => clearSessions());

  it('asks for the current month and shows each vehicle, the unassigned line and the total', () => {
    open();
    const req = report();
    expect([req.request.params.get('view'), req.request.params.get('month') !== null, req.request.params.get('year') !== null]).toEqual(['month', true, true]);
    req.flush(env(REPORT));
    fixture.detectChanges();
    expect([...el().querySelectorAll('table[data-table="vehicles"] tbody tr')].map((r) => r.getAttribute('data-vehicle'))).toEqual(['5', 'none', 'total']);
    expect(el().querySelector('table[data-table="months"]')).toBeNull();
  });

  it('opens the details of the unassigned line without a vehicle id', () => {
    open();
    report().flush(env(REPORT));
    fixture.detectChanges();
    el().querySelector<HTMLButtonElement>('tr[data-vehicle="none"] button')!.click();
    const req = http.expectOne((r) => r.url === `${URL}/details`);
    expect(req.request.params.has('vehicleId')).toBe(false);
    req.flush(env(DETAILS));
    fixture.detectChanges();
    expect(el().querySelector('table[data-table="students"]')!.textContent).toContain('Asha');
    expect(el().querySelector('table[data-table="driver-pay"]')!.textContent).toContain('Ramesh');
  });

  it('writes the lines and the total to the export', () => {
    const lines = vehicleEarningsCsv(REPORT).split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain('1900.00,1200.00,350.00,600.00,250.00');
    expect(lines[3]).toContain('Total April 2026');
  });

  it('is for the School Admin and the Accountant only, and needs both Finance and Transport', () => {
    for (const role of Object.values(ROLES)) {
      const allowed = role === ROLES.SCHOOL_ADMIN || role === ROLES.ACCOUNTANT;
      expect([role, canAccess('/finance/vehicle-earnings', [role])]).toEqual([role, allowed]);
    }
    expect(featuresForUrl('/finance/vehicle-earnings')).toEqual(['FINANCE', 'TRANSPORT']);
    expect(featuresForUrl('/finance/expenses')).toEqual(['FINANCE']);
  });
});
