import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { environment } from '../../../../../environments/environment';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { clearSessions, makeUser, seedSession } from '../../../../core/testing/auth-test-utils';
import { FeeRefund } from '../../../finance/models/finance.model';
import { FeeReceipt, PaymentSummary } from '../../models/fee-payment.model';
import { StudentFeeDues, StudentFeeItems } from '../../models/student-billing.model';
import { StudentFees } from '../../models/student-fees.model';
import { StudentFeesTabComponent } from './student-fees-tab.component';

const API = environment.apiUrl;
const URL = `${API}/api/StudentFee/DPS001ST001`;
const env = <T>(data: T, statusCode = 200) => ({ status: true, statusCode, message: 'ok', data });

const base: StudentFees = {
  studentId: 'DPS001ST001', studentName: 'Abhinav Kumar', academicYearId: 1, academicYearName: '2026-27', classId: 10, className: 'Class 1',
  feeStructureId: null, structureName: null, structureIsActive: false, lines: [], concessions: [], totals: [],
  availableStructures: [
    { feeStructureId: 5, structureName: 'Class 1 Fees', classId: 10, className: 'Class 1' },
    { feeStructureId: 6, structureName: 'Class 2 Fees', classId: 11, className: 'Class 2' },
  ],
  availableConcessions: [],
};

const assigned: StudentFees = {
  ...base,
  feeStructureId: 5, structureName: 'Class 1 Fees', structureIsActive: true,
  lines: [
    { feeTypeId: 1, feeTypeName: 'Tuition', feeTypeCode: 'TUI', frequencyId: 2, frequencyName: 'Monthly', amount: 2500, discount: 250, netAmount: 2250 },
    { feeTypeId: 2, feeTypeName: 'Library', feeTypeCode: 'LIB', frequencyId: 5, frequencyName: 'Annual', amount: 600, discount: 0, netAmount: 600 },
  ],
  totals: [
    { frequencyId: 2, frequencyName: 'Monthly', gross: 2500, concession: 250, netPayable: 2250 },
    { frequencyId: 5, frequencyName: 'Annual', gross: 600, concession: 0, netPayable: 600 },
  ],
  concessions: [
    { studentFeeConcessionId: 1, concessionId: 9, concessionName: 'Sibling 10%', concessionCode: 'SIB', concessionType: 'PERCENTAGE', value: 10,
      applicableFeeTypeId: null, applicableFeeTypeName: null, remarks: 'second child', approvedByName: 'Delhi Public School', appliedAt: '2026-10-14T00:00:00Z', isApplicable: true },
  ],
  availableConcessions: [{ concessionId: 11, concessionName: 'Merit', concessionCode: 'MERIT', concessionType: 'FIXED', value: 500, applicableFeeTypeId: 1, applicableFeeTypeName: 'Tuition' }],
};

const PLANS = [
  { code: 'NONE', name: 'None (one payment per cycle)', installmentsPerCycle: 1, installments: 2 },
  { code: 'QUARTERLY', name: 'Quarterly', installmentsPerCycle: 2, installments: 4 },
  { code: 'MONTHLY', name: 'Monthly', installmentsPerCycle: 6, installments: 12 },
];
const ITEMS: StudentFeeItems = {
  studentId: 'DPS001ST001', academicYearId: 1, academicYearName: '2026-27', annualNetTotal: 30000,
  items: [
    { studentFeeItemId: 7, feeTypeId: 1, feeTypeName: 'Tuition', feeTypeCode: 'TUI', frequencyId: 2, frequencyName: 'Half-Yearly', structureFrequencyName: 'Half-Yearly',
      installmentPlan: 'NONE', installmentPlanName: 'None (one payment per cycle)', allowedPlans: PLANS, effectiveFrom: '2026-04-01', dueDay: 10, isOptional: false, baseAmount: 2500, concessionAmount: 0, netAmount: 2500, annualNetAmount: 30000, isApplicable: true, dueCount: 12, nextDueDate: '2026-11-10', totalDue: 30000, totalPaid: 0 },
  ],
};
const DUES: StudentFeeDues = {
  studentId: 'DPS001ST001', academicYearId: 1, academicYearName: '2026-27', totalDue: 5000, totalPaid: 2500, outstanding: 2500, overdueAmount: 0, overdueCount: 0,
  dues: [
    { feeDueId: 1, studentFeeItemId: 7, feeTypeName: 'Tuition', frequencyName: 'Monthly', dueDate: '2026-10-10', amountDue: 2500, amountPaid: 2500, outstanding: 0, status: 'Paid' },
    { feeDueId: 2, studentFeeItemId: 7, feeTypeName: 'Tuition', frequencyName: 'Monthly', dueDate: '2026-09-10', amountDue: 2500, amountPaid: 0, outstanding: 2500, status: 'Overdue' },
    { feeDueId: 3, studentFeeItemId: 7, feeTypeName: 'Tuition', frequencyName: 'Monthly', dueDate: '2026-11-10', amountDue: 2500, amountPaid: 0, outstanding: 2500, status: 'Pending' },
  ],
};

const PAYMENTS: PaymentSummary[] = [
  { paymentId: 11, receiptNumber: 'RCP-2026-0001', paymentDate: '2026-10-10T08:30:00Z', amount: 2500, paymentMode: 'Cash', collectedByName: 'Delhi Public School', dueCount: 1, status: 'Active' },
];
const RECEIPT: FeeReceipt = {
  paymentId: 12, receiptNumber: 'RCP-2026-0002', paymentDate: '2026-10-16T08:30:00Z', amount: 2500, paymentMode: 'UPI', remarks: null, collectedByName: 'Delhi Public School', status: 'Active',
  school: { name: 'Delhi Public School', address: 'Main Road' }, student: { studentId: 'DPS001ST001', name: 'Abhinav Kumar', className: 'Class 1', academicYearName: '2026-27' },
  lines: [{ feeDueId: 2, feeTypeName: 'Tuition', frequencyName: 'Monthly', dueDate: '2026-09-10', amountDue: 2500, allocatedAmount: 2500, paidToDate: 2500 }],
};

describe('StudentFeesTabComponent', () => {
  let fixture: ComponentFixture<StudentFeesTabComponent>;
  let http: HttpTestingController;
  const cmp = () => fixture.componentInstance as unknown as Record<string, any>; // protected members
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  function open(fees: StudentFees) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentFeesTabComponent);
    fixture.componentRef.setInput('studentId', 'DPS001ST001');
    fixture.detectChanges();
    http.expectOne(URL).flush(env(fees));
    if (fees.feeStructureId) flushBilling();
    else { flushPayments(); flushNoStructureDues(); }
    fixture.detectChanges();
  }

  /** No structure for this year: the tab still asks the dues once, for earlier years' unpaid installments (none here). */
  function flushNoStructureDues(dues: StudentFeeDues = { ...DUES, dues: [], earlierYears: [], outstandingEarlierYears: 0, earlierDues: [] }) {
    http.expectOne(`${URL}/fee-dues`).flush(env(dues));
  }

  const REFUNDS_URL = `${API}/api/SchoolFinance/refunds`;
  const refundPage = (items: FeeRefund[] = []) => ({ items, totalCount: items.length, page: 1, pageSize: 100, activeTotal: items.filter((r) => r.status === 'Active').reduce((t, r) => t + r.amount, 0) });

  /** The payment history, and (for a School Admin or an Accountant, the roles that may read refunds) the refunds read beside it. */
  function flushPayments(payments: PaymentSummary[] = PAYMENTS, refunds: FeeRefund[] = []) {
    http.expectOne(`${API}/api/FeePayment/students/DPS001ST001`).flush(env(payments));
    flushRefunds(refunds);
  }

  function flushRefunds(refunds: FeeRefund[] = []) {
    for (const r of http.match((q) => q.url === REFUNDS_URL)) r.flush(env(refundPage(refunds)));
  }

  /** Once a structure is assigned the tab also loads the fee items and the installment schedule. */
  function flushBilling(items: StudentFeeItems = ITEMS, dues: StudentFeeDues = DUES) {
    flushPayments();
    http.expectOne(`${URL}/fee-items`).flush(env(items));
    http.expectOne(`${URL}/fee-dues`).flush(env(dues));
    fixture.detectChanges();
  }

  afterEach(() => {
    http.verify();
    clearSessions();
  });

  it('no structure: explains it and offers Assign, with only the student\'s own class by default', () => {
    open(base);
    expect(text()).toContain('No fee structure assigned');
    expect(text()).toContain('Assign Fee Structure');
    expect(cmp()['structureOptions']().map((o: { label: string }) => o.label)).toEqual(['Class 1 Fees']);
    cmp()['showOtherClasses'].set(true);
    expect(cmp()['structureOptions']().map((o: { label: string }) => o.label)).toEqual(['Class 1 — Class 1 Fees', 'Class 2 — Class 2 Fees']);
  });

  it('assigning PUTs the structure id and then shows the returned fees', () => {
    open(base);
    cmp()['openAssign']();
    cmp()['structureControl'].setValue('5');
    cmp()['submitAssign']();
    const req = http.expectOne(`${URL}/structure`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ feeStructureId: 5 });
    req.flush(env(assigned));
    flushBilling();
    expect(text()).toContain('Class 1 Fees');
    expect(cmp()['assignOpen']()).toBe(false);
  });

  it('assign needs a selection', () => {
    open(base);
    cmp()['openAssign']();
    cmp()['submitAssign']();
    http.expectNone(`${URL}/structure`);
    expect(cmp()['structureError']()).toBeTruthy();
  });

  it('shows the fee heads, concessions and net payable per frequency (never one blended total)', () => {
    open(assigned);
    expect(text()).toContain('Tuition');
    expect(text()).toContain('₹2,500.00');
    expect(text()).toContain('Sibling 10%');
    expect(text()).toContain('second child');
    expect(cmp()['totals']()).toEqual([
      { frequencyName: 'Monthly', gross: '₹2,500.00', concession: '− ₹250.00', net: '₹2,250.00' },
      { frequencyName: 'Annual', gross: '₹600.00', concession: '—', net: '₹600.00' },
    ]);
    expect(text()).toContain('not added together');
  });

  it('existing concessions are shown read-only: no Add Concession, a Remove for the School Admin, and a pointer to the payment form', () => {
    open(assigned);
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((b) => b.textContent?.trim() ?? '');
    expect(buttons.some((b) => b.includes('Add Concession'))).toBe(false);
    expect(buttons.some((b) => b.includes('Remove'))).toBe(true);
    expect(text()).toContain('Sibling 10%');
    expect(text()).toContain('New concessions are chosen when collecting a payment');
    expect(cmp()['openConcession']).toBeUndefined();
    expect(cmp()['submitConcession']).toBeUndefined();
  });

  it('removing a concession asks first, then DELETEs it', async () => {
    open(assigned);
    vi.spyOn(TestBed.inject(ConfirmDialogService), 'confirm').mockResolvedValue(true);
    await cmp()['removeConcession'](assigned.concessions[0]);
    const req = http.expectOne(`${URL}/concessions/9`);
    expect(req.request.method).toBe('DELETE');
    req.flush(env({ ...assigned, concessions: [] }));
    flushBilling();
    expect(text()).toContain('No concessions assigned to this student');
  });

  it('a student with no enrollment gets an explanation, not an assign button', () => {
    open({ ...base, academicYearId: null, classId: null, className: null, academicYearName: null });
    expect(text()).toContain('not enrolled in any class');
    expect(text()).not.toContain('Assign Fee Structure');
  });

  it('shows each fee head with how often it is paid, and the installment schedule with coloured status badges', () => {
    open(assigned);
    expect(text()).toContain('Fee items');
    expect(cmp()['itemRows']()[0]).toMatchObject({ feeTypeName: 'Tuition', frequencyName: 'Half-Yearly', applicable: 'Yes', annualNet: '₹30,000.00', dues: '12' });
    expect(cmp()['dueRows']().map((r: { status: string }) => r.status)).toEqual(['Paid', 'Overdue', 'Pending']);

    const pills = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.pill')].map((e) => [e.textContent?.trim(), e.className]);
    const tone = (label: string) => String(pills.find((p) => p[0] === label)?.[1]);
    expect(tone('Paid')).toContain('tone-green');
    expect(tone('Overdue')).toContain('tone-red');
    expect(tone('Pending')).toContain('tone-yellow');
    expect(cmp()['dueSummary']()).toMatchObject({ total: '₹5,000.00', paid: '₹2,500.00', outstanding: '₹2,500.00' });
  });

  it('shows the Transport fee like any other fee line (source, area, locked amount, due dates, paid status) and sends the edit to the Transport card', () => {
    const tuition = ITEMS.items[0];
    const transport = {
      ...tuition, studentFeeItemId: 8, feeTypeId: 9, feeTypeName: 'Transport Fee', feeTypeCode: 'TRANSPORT', source: 'TRANSPORT' as const, areaName: 'Civil Lines',
      frequencyName: 'Monthly', structureFrequencyName: 'Monthly', baseAmount: 600, netAmount: 600, annualNetAmount: 7200, isOptional: true, dueCount: 8, totalDue: 4800, totalPaid: 600,
    };
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentFeesTabComponent);
    fixture.componentRef.setInput('studentId', 'DPS001ST001');
    fixture.detectChanges();
    http.expectOne(URL).flush(env(assigned));
    flushBilling(
      { ...ITEMS, items: [tuition, transport] },
      { ...DUES, dues: [...DUES.dues, { feeDueId: 9, studentFeeItemId: 8, feeTypeName: 'Transport Fee', frequencyName: 'Monthly', dueDate: '2026-12-10', amountDue: 600, amountPaid: 600, outstanding: 0, status: 'Paid' }] },
    );
    const rows = cmp()['itemRows']() as { feeTypeName: string; isTransport: boolean; areaName: string; paid: string }[];
    expect(rows.find((r) => r.feeTypeName === 'Transport Fee')).toMatchObject({ isTransport: true, areaName: 'Civil Lines', paid: '₹600.00' });
    expect(rows.find((r) => r.feeTypeName === 'Tuition')?.isTransport).toBe(false);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-source="transport"]')?.textContent).toContain('Civil Lines');
    expect(root.querySelectorAll('[data-note="transport-card"]').length).toBe(1);            // only the Transport row points to the card
    expect(root.querySelectorAll('[aria-label="Change installment plan or applicability"]').length).toBe(1);   // Tuition keeps its Edit button
    expect(cmp()['dueRows']().some((r: { feeTypeName: string; status: string }) => r.feeTypeName === 'Transport Fee' && r.status === 'Paid')).toBe(true);
  });

  it('changing an item\'s installment plan PUTs just that change, then refreshes the schedule', () => {
    open(assigned);
    expect(cmp()['itemRows']()[0].planName).toBe('None');
    cmp()['openEdit'](cmp()['itemRows']()[0]);
    expect(cmp()['editPlanOptions']().map((o: { value: string }) => o.value)).toEqual(['NONE', 'QUARTERLY', 'MONTHLY']);
    cmp()['planControl'].setValue('QUARTERLY');
    cmp()['submitEdit']();

    const req = http.expectOne(`${URL}/fee-items/7`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ installmentPlan: 'QUARTERLY' });   // applicability unchanged -> not sent
    req.flush(env({ ...ITEMS, items: [{ ...ITEMS.items[0], installmentPlan: 'QUARTERLY', installmentPlanName: 'Quarterly', dueCount: 4 }] }));
    // the schedule and the concession totals both move
    http.expectOne(URL).flush(env(assigned));
    http.expectOne(`${URL}/fee-dues`).flush(env(DUES));
    fixture.detectChanges();
    expect(cmp()['editing']()).toBeNull();
    expect(cmp()['itemRows']()[0].planName).toBe('Quarterly');
  });

  it('the edit dialog explains the mid-cycle spread with an example, only for a plan that splits the cycle', () => {
    open(assigned);
    cmp()['openEdit'](cmp()['itemRows']()[0]);
    cmp()['planControl'].setValue('NONE');
    expect(cmp()['midCycleHint']()).toBeNull();
    cmp()['planControl'].setValue('MONTHLY');
    expect(cmp()['midCycleHint']()).toContain('the full cycle amount is spread over the remaining months of that cycle');
    expect(cmp()['midCycleHint']()).toContain('₹2,500 over 4 months = ₹625 each');
  });

  it('fee items are a plain grid (no table with an off-screen actions column): one row per item with its Edit button', () => {
    open(assigned);
    const rows = (fixture.nativeElement as HTMLElement).querySelectorAll('.items .item:not(.head)');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Tuition');
    expect(rows[0].querySelector('app-button')?.getAttribute('aria-label')).toBe('Change installment plan or applicability');
    expect(rows[0].querySelectorAll('[data-label]').length).toBeGreaterThanOrEqual(5);   // every value carries its label for the stacked layout
  });

  it('a NON-optional fee head cannot be switched off from the dialog (no checkbox, just an explanation)', () => {
    open(assigned);
    cmp()['openEdit'](cmp()['itemRows']()[0]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.dialog input[type="checkbox"]')).toBeNull();
    expect(text()).toContain('not an optional fee');
  });

  it('switching an OPTIONAL fee head off sends isApplicable=false', () => {
    open({ ...assigned });
    http.verify();
    // same data, but Tuition is now optional
    cmp()['items'].set({ ...ITEMS, items: [{ ...ITEMS.items[0], isOptional: true }] });
    fixture.detectChanges();
    cmp()['openEdit'](cmp()['itemRows']()[0]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.dialog input[type="checkbox"]')).not.toBeNull();
    cmp()['applicableControl'].setValue(false);
    cmp()['submitEdit']();
    const req = http.expectOne(`${URL}/fee-items/7`);
    expect(req.request.body).toEqual({ isApplicable: false });
    req.flush(env({ ...ITEMS, items: [{ ...ITEMS.items[0], isOptional: true, isApplicable: false, dueCount: 0 }] }));
    http.expectOne(URL).flush(env(assigned));
    http.expectOne(`${URL}/fee-dues`).flush(env({ ...DUES, dues: [] }));
    fixture.detectChanges();
    expect(cmp()['itemRows']()[0]).toMatchObject({ applicable: 'No', annualNet: '—', dues: '—' });
  });

  it('closing the edit dialog without changing anything sends nothing', () => {
    open(assigned);
    cmp()['openEdit'](cmp()['itemRows']()[0]);
    cmp()['submitEdit']();
    http.expectNone(`${URL}/fee-items/7`);
    expect(cmp()['editing']()).toBeNull();
  });

  describe('payments', () => {
    const DUE_URL = `${URL}/fee-dues`;

    it('lists the payment history with receipt number, date, amount, mode and collector', () => {
      open(assigned);
      expect(cmp()['paymentRows']()[0]).toMatchObject({ receiptNumber: 'RCP-2026-0001', amount: '₹2,500.00', paymentMode: 'Cash', collectedByName: 'Delhi Public School' });
      expect(text()).toContain('RCP-2026-0001');
    });

    it('Collect Payment is enabled only while some installment still has a balance', () => {
      open(assigned);
      const button = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) => b.textContent?.includes('Collect Payment')) as HTMLButtonElement;
      expect(button().disabled).toBe(false);   // DUES has an overdue and a pending installment

      cmp()['dues'].set({ ...DUES, dues: DUES.dues.map((d) => ({ ...d, amountPaid: d.amountDue, outstanding: 0, status: 'Paid' })) });
      fixture.detectChanges();
      expect(button().disabled).toBe(true);
    });

    it('opens the dialog with the student\'s installments, and after recording shows the receipt and refreshes the schedule and history', () => {
      open(assigned);
      cmp()['openCollect']();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('app-collect-payment-dialog')).not.toBeNull();
      http.expectOne(`${API}/api/TaxType`).flush(env([]));   // the dialog asks for the school's tax types and concessions when it opens
      http.expectOne(`${API}/api/FeePayment/concessions`).flush(env([]));
      http.expectOne(`${API}/api/LateFee/rule`).flush(env({ enabled: false, ruleType: null, amount: null, percent: null, graceDays: 0, capPerDue: null, taxApplies: false, updatedAt: null, updatedBy: null, feeTypes: [] }));   // and the late fee rule (read-only preview, off here)

      cmp()['onRecorded'](RECEIPT);
      http.expectOne(URL).flush(env(assigned));
      http.expectOne(DUE_URL).flush(env(DUES));
      http.expectOne(`${URL}/fee-items`).flush(env(ITEMS));
      http.expectOne(`${API}/api/FeePayment/students/DPS001ST001`).flush(env([{ ...PAYMENTS[0] }, { ...PAYMENTS[0], paymentId: 12, receiptNumber: 'RCP-2026-0002' }]));
      flushRefunds();
      fixture.detectChanges();

      expect(cmp()['collectOpen']()).toBe(false);
      expect(cmp()['receipt']()).toEqual({ data: RECEIPT, justPaid: true });
      expect(text()).toContain('RCP-2026-0002');
      expect(cmp()['paymentRows']().length).toBe(2);
    });

    const voidButton = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) => b.textContent?.includes('Void Payment')) as HTMLButtonElement | undefined;

    it('shows a Void Payment button on Active rows only; a Voided row shows a red VOID status and no action', () => {
      open(assigned);
      expect(voidButton()).toBeDefined();

      cmp()['payments'].set([{ ...PAYMENTS[0], status: 'Voided', voidReason: 'Wrong student', voidedByName: 'Office' }]);
      fixture.detectChanges();
      expect(voidButton()).toBeUndefined();
      expect(text()).toContain('Voided');
      expect((fixture.nativeElement as HTMLElement).querySelector('.pill.tone-red')).not.toBeNull();
      expect(text()).toContain('Receipt');   // still viewable
    });

    it('Accountant: can collect and void, but cannot change how the student is billed (structure, concessions, item frequency)', () => {
      clearSessions();
      seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['Accountant'] }) });
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(StudentFeesTabComponent);
      fixture.componentRef.setInput('studentId', 'DPS001ST001');
      fixture.detectChanges();
      http.expectOne(URL).flush(env(assigned));
      flushBilling();
      fixture.detectChanges();
      const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((b) => b.textContent?.trim() ?? '');
      expect(buttons.some((b) => b.includes('Collect Payment'))).toBe(true);
      expect(voidButton()).toBeDefined();
      for (const hidden of ['Change Fee Structure', 'Assign Fee Structure', 'Add Concession', 'Remove', 'Edit']) expect(buttons.some((b) => b.includes(hidden))).toBe(false);
    });

    it('the Void Payment button is hidden from roles that may not void (the API refuses them too)', () => {
      clearSessions();
      seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['Principal'] }) });
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      http = TestBed.inject(HttpTestingController);
      fixture = TestBed.createComponent(StudentFeesTabComponent);
      fixture.componentRef.setInput('studentId', 'DPS001ST001');
      fixture.detectChanges();
      http.expectOne(URL).flush(env(assigned));
      flushBilling();
      fixture.detectChanges();
      expect(voidButton()).toBeUndefined();
      expect(text()).toContain('RCP-2026-0001');
    });

    it('voiding needs a typed reason (submit disabled until then), POSTs it, then refreshes the history and the installments without a reload', () => {
      open(assigned);
      cmp()['openVoid'](cmp()['paymentRows']()[0]);
      fixture.detectChanges();
      const confirm = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('app-modal button')].find((b) => b.textContent?.includes('Void Payment')) as HTMLButtonElement;
      expect(confirm().disabled).toBe(true);

      cmp()['voidReasonControl'].setValue('   ');
      fixture.detectChanges();
      expect(confirm().disabled).toBe(true);   // blank is not a reason

      cmp()['voidReasonControl'].setValue('Entered against the wrong student');
      fixture.detectChanges();
      expect(confirm().disabled).toBe(false);

      cmp()['submitVoid']();
      const req = http.expectOne(`${API}/api/FeePayment/11/void`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ voidReason: 'Entered against the wrong student' });
      req.flush(env({ ...PAYMENTS[0], status: 'Voided', voidReason: 'Entered against the wrong student' }));

      // the history and the schedule are re-read straight away
      http.expectOne(`${API}/api/FeePayment/students/DPS001ST001`).flush(env([{ ...PAYMENTS[0], status: 'Voided', voidReason: 'Entered against the wrong student' }]));
      flushRefunds();
      http.expectOne(URL).flush(env(assigned));
      http.expectOne(DUE_URL).flush(env({ ...DUES, dues: DUES.dues.map((d) => ({ ...d, amountPaid: 0, outstanding: d.amountDue, status: 'Overdue' })) }));
      http.expectOne(`${URL}/fee-items`).flush(env({ ...ITEMS, items: [{ ...ITEMS.items[0], totalPaid: 0 }] }));
      fixture.detectChanges();

      expect(cmp()['voiding']()).toBeNull();
      expect(cmp()['dues']().dues.every((d: { status: string }) => d.status === 'Overdue')).toBe(true);   // the Paid installment flipped back
      expect(cmp()['paymentRows']()[0].status).toBe('Voided');
      expect(voidButton()).toBeUndefined();
    });

    it('per fee item, Paid and Outstanding come from the real payments (and update after a void)', () => {
      open(assigned);
      expect(cmp()['itemRows']()[0]).toMatchObject({ paid: '₹0.00', outstanding: '₹30,000.00' });
      cmp()['items'].set({ ...ITEMS, items: [{ ...ITEMS.items[0], totalPaid: 7500 }] });
      expect(cmp()['itemRows']()[0]).toMatchObject({ paid: '₹7,500.00', outstanding: '₹22,500.00' });
      cmp()['items'].set({ ...ITEMS, items: [{ ...ITEMS.items[0], isApplicable: false, dueCount: 0, totalDue: 0, totalPaid: 0 }] });
      expect(cmp()['itemRows']()[0]).toMatchObject({ paid: '—', outstanding: '—' });
    });

    it('"Receipt" in the history fetches that receipt for reprint', () => {
      open(assigned);
      cmp()['viewReceipt'](cmp()['paymentRows']()[0]);
      const req = http.expectOne(`${API}/api/FeePayment/11/receipt`);
      expect(req.request.method).toBe('GET');
      req.flush(env(RECEIPT));
      fixture.detectChanges();
      expect(cmp()['receipt']()).toEqual({ data: RECEIPT, justPaid: false });
      expect((fixture.nativeElement as HTMLElement).querySelector('app-fee-receipt-dialog')).not.toBeNull();
    });
  });

  const EARLIER_DUES: StudentFeeDues = {
    ...DUES, earlierYears: [{ academicYearId: 1, academicYearName: '2025-26', outstanding: 300 }], outstandingEarlierYears: 300,
    earlierDues: [{ feeDueId: 90, studentFeeItemId: 9, feeTypeId: 1, feeTypeName: 'Tuition Fee', frequencyName: 'Monthly', dueDate: '2025-06-10', amountDue: 300, amountPaid: 0, outstanding: 300, status: 'Overdue', academicYearName: '2025-26' }],
  };

  it('shows "Outstanding from earlier years" per year beside the current year figures', () => {
    open(assigned);
    cmp()['dues'].set(EARLIER_DUES);   // the schedule as the server now returns it, with earlier years
    fixture.detectChanges();
    const t = (fixture.nativeElement as HTMLElement).querySelector('[data-earlier-years]')?.textContent ?? '';
    expect(t).toContain('Outstanding from earlier years');
    expect(t).toContain('2025-26');
    expect(t).toContain('300');
  });

  it('a student with no structure this year but earlier dues can still pay them: the schedule loads and Collect Payment is on', () => {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['School Admin'] }) });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentFeesTabComponent);
    fixture.componentRef.setInput('studentId', 'DPS001ST001');
    fixture.detectChanges();
    http.expectOne(URL).flush(env(base));
    flushPayments();
    flushNoStructureDues({ ...EARLIER_DUES, dues: [] });
    fixture.detectChanges();
    expect(cmp()['canCollect']()).toBe(true);
  });

  // ---------------------------------------------------------------------------------------------- refunds (stage 6)
  const REFUND: FeeRefund = {
    refundId: 5, voucherNumber: 'RFD-2026-0001', paymentId: 11, receiptNumber: 'RCP-2026-0001', paymentAmount: 2500, studentId: 'DPS001ST001', amount: 400, date: '2026-10-12',
    paymentMode: 'Cash', reason: 'Paid twice', status: 'Active', createdAt: '2026-10-12T08:00:00Z', paymentRefundable: 2100,
  };

  function openAs(role: string, refunds: FeeRefund[]) {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: [role] }) });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentFeesTabComponent);
    fixture.componentRef.setInput('studentId', 'DPS001ST001');
    fixture.detectChanges();
    http.expectOne(URL).flush(env(assigned));
    http.expectOne(`${API}/api/FeePayment/students/DPS001ST001`).flush(env(PAYMENTS));
    flushRefunds(refunds);
    http.expectOne(`${URL}/fee-items`).flush(env(ITEMS));
    http.expectOne(`${URL}/fee-dues`).flush(env(DUES));
    fixture.detectChanges();
  }
  const buttonsText = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((b) => b.textContent?.trim() ?? '');

  it('School Admin: a payment shows what was refunded, offers Refund while something is left, and cannot be voided until the refund is', () => {
    openAs('School Admin', [REFUND]);
    const row = cmp()['paymentRows']()[0];
    expect([row.refunded, row.refundable, row.hasActiveRefund]).toEqual(['₹400.00', 2100, true]);
    expect(buttonsText().some((b) => b.includes('Refund') && !b.includes('Void'))).toBe(true);
    const host = (fixture.nativeElement as HTMLElement).querySelector('app-button[aria-label^="Void payment"]') as HTMLElement;
    expect((host.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    expect(host.getAttribute('title')).toBe('Void the refund first');
    // the refunds list, with the voucher and a way to void it
    expect(text()).toContain('RFD-2026-0001');
    expect(buttonsText().some((b) => b.includes('Void Refund'))).toBe(true);
  });

  it('a payment refunded in full offers no Refund, and a voided refund frees the payment again', () => {
    openAs('School Admin', [{ ...REFUND, amount: 2500, paymentRefundable: 0 }]);
    expect(cmp()['paymentRows']()[0].refundable).toBe(0);
    expect(buttonsText().some((b) => b === 'Refund')).toBe(false);
    cmp()['refunds'].set([{ ...REFUND, amount: 2500, status: 'Voided', voidReason: 'wrong payment' }]);
    fixture.detectChanges();
    expect(cmp()['paymentRows']()[0].hasActiveRefund).toBe(false);
    expect(cmp()['paymentRows']()[0].refundable).toBe(2500);
    expect(buttonsText().some((b) => b.includes('Refund') && !b.includes('Void'))).toBe(true);
  });

  it('Accountant: reads the refunds but cannot record or void one; a Principal does not even ask for them', () => {
    openAs('Accountant', [REFUND]);
    expect(text()).toContain('RFD-2026-0001');
    expect(buttonsText().some((b) => b.includes('Refund'))).toBe(false);
    expect(cmp()['paymentRows']()[0].refunded).toBe('₹400.00');

    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'DPS261013001', roles: ['Principal'] }) });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(StudentFeesTabComponent);
    fixture.componentRef.setInput('studentId', 'DPS001ST001');
    fixture.detectChanges();
    http.expectOne(URL).flush(env(assigned));
    flushBilling();
    http.expectNone(REFUNDS_URL);
  });

  it('the Refund dialog posts the refund for that payment once, with a reason, then the list is read again', () => {
    openAs('School Admin', []);
    cmp()['openRefund'](cmp()['paymentRows']()[0]);
    fixture.detectChanges();
    expect(text()).toContain('Refund receipt RCP-2026-0001');
    expect(text()).toContain('₹2,500.00');
    const dialog = fixture.debugElement.query((d) => d.name === 'app-refund-dialog').componentInstance as Record<string, any>;
    dialog['form'].patchValue({ amount: 400, paymentMode: 'Cash', reason: 'Paid twice' });
    dialog['submit']();
    const req = http.expectOne(`${API}/api/SchoolFinance/fee-payments/11/refunds`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({ amount: 400, paymentMode: 'Cash', reason: 'Paid twice', reference: null });
    expect(typeof req.request.body.requestId).toBe('string');
    req.flush(env({ ...REFUND }, 201));
    flushRefunds([REFUND]);
    fixture.detectChanges();
    expect(cmp()['refunding']()).toBeNull();
    expect(text()).toContain('RFD-2026-0001');
  });

  it('the Refund dialog refuses a missing reason, a zero amount and more than is left, and sends nothing', () => {
    openAs('School Admin', [REFUND]);
    cmp()['openRefund'](cmp()['paymentRows']()[0]);
    fixture.detectChanges();
    const dialog = fixture.debugElement.query((d) => d.name === 'app-refund-dialog').componentInstance as Record<string, any>;
    for (const bad of [{ amount: 400, reason: '   ' }, { amount: 0, reason: 'x' }, { amount: 2100.01, reason: 'x' }]) {
      dialog['form'].patchValue({ paymentMode: 'Cash', ...bad });
      dialog['submit']();
      http.expectNone(`${API}/api/SchoolFinance/fee-payments/11/refunds`);
      expect(dialog['form'].invalid).toBe(true);
    }
    dialog['form'].patchValue({ amount: 2100, reason: 'rest of it' });
    expect(dialog['form'].valid).toBe(true);
  });

  it('voiding a refund needs a typed reason and POSTs it', () => {
    openAs('School Admin', [REFUND]);
    cmp()['voidingRefund'].set(REFUND);
    fixture.detectChanges();
    const dialog = fixture.debugElement.query((d) => d.name === 'app-refund-void-dialog').componentInstance as Record<string, any>;
    expect(dialog['ready']()).toBe(false);
    dialog['reason'].setValue('Entered for the wrong payment');
    expect(dialog['ready']()).toBe(true);
    dialog['submit']();
    const req = http.expectOne(`${API}/api/SchoolFinance/refunds/5/void`);
    expect(req.request.body).toEqual({ reason: 'Entered for the wrong payment' });
    req.flush(env({ ...REFUND, status: 'Voided' }));
    flushRefunds([{ ...REFUND, status: 'Voided' }]);
    expect(cmp()['voidingRefund']()).toBeNull();
  });
});
