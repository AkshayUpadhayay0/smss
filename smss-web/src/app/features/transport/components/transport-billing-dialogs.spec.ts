import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../core/testing/auth-test-utils';
import { AreaFeeChangeDialogComponent } from './area-fee-change-dialog/area-fee-change-dialog.component';
import { BillExistingDialogComponent } from './bill-existing-dialog/bill-existing-dialog.component';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });
const AREA = { areaId: 3, areaName: 'Civil Lines', distanceKm: null, transportFee: 800, remarks: null, statusName: 'Active', activeDriverCount: 0 };
const FEE_URL = `${API}/api/TransportBilling/areas/3/fee-change`;

describe('Transport billing dialogs', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    clearSessions();
  });
  const text = (f: ComponentFixture<unknown>) => (f.nativeElement as HTMLElement).textContent ?? '';
  const q = (f: ComponentFixture<unknown>, sel: string) => (f.nativeElement as HTMLElement).querySelector(sel) as HTMLElement | null;

  describe('area fee change', () => {
    const preview = (applyToExisting: boolean) => ({
      areaId: 3, areaName: 'Civil Lines', currentFee: 800, newFee: 900, applyToExisting,
      students: applyToExisting ? [{ studentId: 'S1', studentName: 'Asha Rao', academicYearName: '2026-27', oldFee: 800, newFee: 900, status: 'WILL_CHANGE', duesCreated: 3, duesRemoved: 3, duesKept: 5, amountRemoved: 2400, amountCreated: 2700 }] : [],
      studentsAffected: applyToExisting ? 1 : 0, duesAffected: applyToExisting ? 3 : 0,
    });
    function open() {
      const f = TestBed.createComponent(AreaFeeChangeDialogComponent);
      f.componentRef.setInput('area', AREA);
      f.componentRef.setInput('newFee', 900);
      f.detectChanges();
      return f;
    }

    it('defaults to new assignments only, previews that, and applies with the current fee as the stale guard', () => {
      const f = open();
      expect(text(f)).toContain('Checking what would change');
      const req = http.expectOne(`${FEE_URL}/preview`);
      expect(req.request.body).toEqual({ newFee: 900, expectedCurrentFee: 800, applyToExisting: false });
      req.flush(env(preview(false)));
      f.detectChanges();
      expect(text(f)).toContain('new assignments only');
      expect((q(f, '[data-fee="apply-existing"]') as HTMLInputElement).checked).toBe(false);
      const applied: unknown[] = [];
      f.componentInstance.applied.subscribe((r) => applied.push(r));
      (f.componentInstance as unknown as { apply(): void }).apply();
      const ap = http.expectOne(`${FEE_URL}/apply`);
      expect(ap.request.body).toEqual({ newFee: 900, expectedCurrentFee: 800, applyToExisting: false, confirm: true });
      ap.flush(env({ changeId: 1, mode: 'NEW_ONLY', oldFee: 800, newFee: 900, studentsAffected: 0, duesAffected: 0 }));
      expect(applied.length).toBe(1);
    });

    it('ticking the box re-previews with the students and installments that would change; apply sends applyToExisting', () => {
      const f = open();
      http.expectOne(`${FEE_URL}/preview`).flush(env(preview(false)));
      f.detectChanges();
      const box = q(f, '[data-fee="apply-existing"]') as HTMLInputElement;
      box.checked = true;
      box.dispatchEvent(new Event('change'));
      const req = http.expectOne(`${FEE_URL}/preview`);
      expect(req.request.body.applyToExisting).toBe(true);
      req.flush(env(preview(true)));
      f.detectChanges();
      expect(text(f)).toContain('Asha Rao');
      expect(text(f)).toContain('1 student, 3 installments will be re-priced');
      expect(text(f)).toContain('Paid and already-due installments are kept');
      (f.componentInstance as unknown as { apply(): void }).apply();
      const ap = http.expectOne(`${FEE_URL}/apply`);
      expect(ap.request.body.applyToExisting).toBe(true);
      ap.flush(env({ changeId: 2, mode: 'APPLY_TO_UNPAID_FUTURE', oldFee: 800, newFee: 900, studentsAffected: 1, duesAffected: 3 }));
    });

    it('a failed preview shows an error and Apply stays disabled', () => {
      const f = open();
      http.expectOne(`${FEE_URL}/preview`).flush({ status: false, statusCode: 409, message: 'stale', data: null }, { status: 409, statusText: 'Conflict' });
      f.detectChanges();
      expect(q(f, '[data-fee="failed"]')).not.toBeNull();
      const apply = [...(f.nativeElement as HTMLElement).querySelectorAll('app-button')].find((b) => b.textContent?.includes('Apply fee')) as HTMLElement;
      expect(apply.querySelector('button')?.disabled).toBe(true);
      (f.componentInstance as unknown as { apply(): void }).apply();   // no preview, so nothing is sent
    });
  });

  describe('bill existing', () => {
    const PREVIEW = {
      students: [
        { studentId: 'S1', studentName: 'Asha Rao', academicYearName: '2026-27', areaName: 'Civil Lines', effectiveFee: 800, duesToCreate: 8, amountToCreate: 6400, skipReason: null },
        { studentId: 'S2', studentName: 'Ravi Jain', academicYearName: '2025-26', areaName: 'Civil Lines', effectiveFee: 800, duesToCreate: 0, amountToCreate: 0, skipReason: 'Academic year is closed' },
      ],
      studentsToBill: 1, skipped: 1, duesToCreate: 8, amountToCreate: 6400, frequency: 'Monthly', dueDay: 10,
    };

    it('previews the count and total, then creates on confirm', () => {
      const f = TestBed.createComponent(BillExistingDialogComponent);
      f.detectChanges();
      http.expectOne(`${API}/api/TransportBilling/existing/preview`).flush(env(PREVIEW));
      f.detectChanges();
      expect(text(f)).toContain('1 student will get a Transport fee: 8 installments');
      expect(text(f)).toContain('due on the 10th');
      expect(text(f)).toContain('Academic year is closed');
      const done: unknown[] = [];
      f.componentInstance.applied.subscribe((r) => done.push(r));
      (f.componentInstance as unknown as { apply(): void }).apply();
      const ap = http.expectOne(`${API}/api/TransportBilling/existing/apply`);
      expect(ap.request.body).toEqual({ confirm: true });
      ap.flush(env({ studentsBilled: 1, duesCreated: 8, amountCreated: 6400, skipped: 1 }));
      expect(done.length).toBe(1);
    });

    it('with nothing to bill there is no create button', () => {
      const f = TestBed.createComponent(BillExistingDialogComponent);
      f.detectChanges();
      http.expectOne(`${API}/api/TransportBilling/existing/preview`).flush(env({ ...PREVIEW, students: [], studentsToBill: 0, skipped: 0, duesToCreate: 0, amountToCreate: 0 }));
      f.detectChanges();
      expect(text(f)).toContain('Nothing to bill');
      expect(text(f)).not.toContain('Create fees');
    });

    it('a failed preview shows an error', () => {
      const f = TestBed.createComponent(BillExistingDialogComponent);
      f.detectChanges();
      http.expectOne(`${API}/api/TransportBilling/existing/preview`).flush({ status: false, statusCode: 500, message: 'x', data: null }, { status: 500, statusText: 'err' });
      f.detectChanges();
      expect(q(f, '[data-bill="failed"]')).not.toBeNull();
    });
  });
});
