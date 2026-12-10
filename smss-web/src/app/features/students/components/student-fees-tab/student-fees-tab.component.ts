import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { FEATURES } from '../../../../core/config/features';
import { FeatureService } from '../../../../core/services/feature.service';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, finalize, forkJoin } from 'rxjs';
import { formatInr } from '../../../../core/utils/currency';
import { ConfirmDialogService } from '../../../../core/services/confirm-dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, CardComponent, IconComponent, ModalComponent, SelectComponent, SelectOption, TableColumn, TableComponent, TextareaComponent } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { FeeDueRow, FeeItemRow, midCycleExample, StudentFeeDues, StudentFeeItem, StudentFeeItems, dueStatusTone } from '../../models/student-billing.model';
import { StudentFeeConcession, StudentFeeLineRow, StudentFees } from '../../models/student-fees.model';
import { CollectPaymentDialogComponent } from '../collect-payment/collect-payment.component';
import { FeeReceiptDialogComponent } from '../fee-receipt-dialog/fee-receipt-dialog.component';
import { FEE_MANAGER_ROLES, FeeReceipt, PaymentRow, PaymentSummary, concessionLabel, hasConcession, hasLateFee, hasTax, lateFeeWaived, paymentStatusTone, taxLabel } from '../../models/fee-payment.model';
import { AuthService } from '../../../../core/services/auth.service';
import { StudentService } from '../../services/student.service';
import { FeeRefund } from '../../../finance/models/finance.model';
import { SchoolFinanceService } from '../../../finance/services/finance.service';
import { RefundDialogComponent, RefundablePayment } from '../refund-dialog/refund-dialog.component';
import { RefundVoidDialogComponent } from '../refund-dialog/refund-void-dialog.component';

const LINE_COLUMNS: TableColumn<StudentFeeLineRow>[] = [
  { key: 'feeTypeName', label: 'Fee Head' },
  { key: 'frequencyName', label: 'Frequency' },
  { key: 'amount', label: 'Amount' },
  { key: 'discount', label: 'Concession' },
  { key: 'netAmount', label: 'Net' },
];

const DUE_COLUMNS: TableColumn<FeeDueRow>[] = [
  { key: 'dueDate', label: 'Due Date' },
  { key: 'feeTypeName', label: 'Fee Head' },
  { key: 'amountDue', label: 'Amount Due' },
  { key: 'amountPaid', label: 'Paid' },
  { key: 'status', label: 'Status', type: 'badge', tone: dueStatusTone },
];

const PAYMENT_COLUMNS: TableColumn<PaymentRow>[] = [
  { key: 'receiptNumber', label: 'Receipt No.' },
  { key: 'paymentDate', label: 'Date' },
  { key: 'feeAmount', label: 'Fee' },
  { key: 'concession', label: 'Concession' },
  { key: 'tax', label: 'Tax' },
  { key: 'lateFee', label: 'Late fee' },
  { key: 'amount', label: 'Total paid' },
  { key: 'refunded', label: 'Refunded' },
  { key: 'paymentMode', label: 'Mode' },
  { key: 'collectedByName', label: 'Collected By' },
  { key: 'status', label: 'Status', type: 'badge', tone: paymentStatusTone },
];

/** "15%" or "₹2,000.00". */
const describeValue = (type: 'PERCENTAGE' | 'FIXED', value: number) =>
  type === 'PERCENTAGE' ? `${value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}%` : formatInr(value);

/** The student's Fees tab: assigned structure, fee heads, applied concessions and net payable per frequency. */
@Component({
  selector: 'app-student-fees-tab',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, CollectPaymentDialogComponent, FeeReceiptDialogComponent, IconComponent, ModalComponent, RefundDialogComponent, RefundVoidDialogComponent, SelectComponent, TableComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './student-fees-tab.component.scss',
  templateUrl: './student-fees-tab.component.html',
})
export class StudentFeesTabComponent implements OnInit {
  private readonly students = inject(StudentService);
  private readonly features = inject(FeatureService);
  private readonly finance = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);

  readonly studentId = input.required<string>();

  protected readonly fees = signal<StudentFees | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly busy = signal(false);

  protected readonly lineColumns = LINE_COLUMNS;
  protected readonly dueColumns = DUE_COLUMNS;
  private readonly financeLocked = computed(() => this.features.isLocked(FEATURES.FINANCE));
  /** Fees locked: only the payment history and its receipts; nothing else is asked for. */
  protected readonly feesLocked = computed(() => this.features.isLocked(FEATURES.FEES));
  protected readonly feeSetupOpen = computed(() => !this.features.isLocked(FEATURES.FEE_SETUP));
  protected readonly paymentColumns = computed(() => (this.financeLocked() || this.feesLocked() ? PAYMENT_COLUMNS.filter((c) => c.key !== 'refunded') : PAYMENT_COLUMNS));

  // ---- payments
  protected readonly payments = signal<PaymentSummary[]>([]);
  protected readonly paymentsFailed = signal(false);
  protected readonly collectOpen = signal(false);
  /** The receipt on screen: just recorded, or reopened from the history. */
  protected readonly receipt = signal<{ data: FeeReceipt; justPaid: boolean } | null>(null);
  protected readonly receiptLoading = signal<number | null>(null);

  /**
   * Changing HOW a student is billed (structure, concessions, per-item frequency / opt-out) is School Admin only. The Accountant
   * collects and voids payments (below) and reads everything. UI-only for now: the API has no role checks on these endpoints yet.
   */
  protected readonly canConfigure = computed(() => this.auth.currentUserRoles().some((r) => r.trim().toLowerCase() === 'school admin'));

  // ---- refunds (stage 6): money paid back, shown beside the payment it belongs to. A School Admin records and voids them; an Accountant only reads.
  protected readonly canRefund = computed(() => !this.financeLocked() && this.auth.currentUserRoles().some((r) => r.trim().toLowerCase() === 'school admin'));
  private readonly canSeeRefunds = computed(() => !this.financeLocked() && !this.feesLocked() && this.auth.currentUserRoles().some((r) => ['school admin', 'accountant'].includes(r.trim().toLowerCase())));
  protected readonly inr = formatInr;
  protected readonly refunds = signal<FeeRefund[]>([]);
  protected readonly refunding = signal<RefundablePayment | null>(null);
  protected readonly voidingRefund = signal<FeeRefund | null>(null);
  /** What each payment has had refunded (active refunds only). */
  private readonly refundedBy = computed(() => {
    const map = new Map<number, number>();
    for (const r of this.refunds()) if (r.status === 'Active') map.set(r.paymentId, (map.get(r.paymentId) ?? 0) + r.amount);
    return map;
  });

  // ---- void a payment
  protected readonly canVoid = computed(() => this.auth.currentUserRoles().some((r) => (FEE_MANAGER_ROLES as readonly string[]).includes(r)));
  protected readonly voiding = signal<PaymentRow | null>(null);
  protected readonly voidReasonControl = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(500)] });
  /** Submit stays disabled until there is a real (non-blank) reason. */
  protected readonly voidReasonText = toSignal(this.voidReasonControl.valueChanges, { initialValue: '' });
  protected readonly voidReady = computed(() => this.voidReasonText().trim().length > 0 && !this.busy());

  /** Collecting needs at least one installment with something left to pay. */
  protected readonly canCollect = computed(() => (this.dues()?.dues ?? []).some((d) => d.outstanding > 0) || (this.dues()?.earlierDues ?? []).some((d) => d.outstanding > 0));

  protected readonly paymentRows = computed<PaymentRow[]>(() =>
    this.payments().map((p) => ({
      paymentId: p.paymentId,
      receiptNumber: p.receiptNumber,
      paymentDate: new Date(p.paymentDate).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      // the cash fee; with a concession the gross, the discount and why are in the Concession column and on the receipt
      feeAmount: formatInr(p.feeAmount ?? p.amount),
      concession: hasConcession(p) ? `${concessionLabel(p)} · − ${formatInr(p.concessionAmount ?? 0)}` : '—',
      tax: hasTax(p) ? `${taxLabel(p)} · ${formatInr(p.taxAmount ?? 0)}` : '—',
      lateFee: hasLateFee(p) ? formatInr(p.lateFee!.amount) : lateFeeWaived(p) ? 'Waived' : '—',
      amount: formatInr(p.amount),
      refunded: (this.refundedBy().get(p.paymentId) ?? 0) > 0 ? formatInr(this.refundedBy().get(p.paymentId)!) : '—',
      total: p.amount,
      refundable: Math.max(Math.round((p.amount - (this.refundedBy().get(p.paymentId) ?? 0)) * 100) / 100, 0),
      hasActiveRefund: (this.refundedBy().get(p.paymentId) ?? 0) > 0,
      paymentMode: p.paymentMode,
      collectedByName: p.collectedByName ?? '—',
      status: p.status,
    })),
  );

  // ---- fee items and the installment schedule
  protected readonly items = signal<StudentFeeItems | null>(null);
  protected readonly dues = signal<StudentFeeDues | null>(null);
  protected readonly billingFailed = signal(false);

  // ---- edit-item dialog
  protected readonly editing = signal<StudentFeeItem | null>(null);
  protected readonly planControl = new FormControl('NONE', { nonNullable: true });
  protected readonly applicableControl = new FormControl(true, { nonNullable: true });

  protected readonly itemRows = computed<FeeItemRow[]>(() =>
    (this.items()?.items ?? []).map((i) => ({
      studentFeeItemId: i.studentFeeItemId,
      feeTypeName: i.feeTypeName,
      frequencyName: i.frequencyName,
      planName: i.installmentPlan === 'NONE' ? 'None' : i.installmentPlanName,
      applicable: i.isApplicable ? 'Yes' : 'No',
      netAmount: `${formatInr(i.netAmount)} / ${i.structureFrequencyName}`,
      annualNet: i.isApplicable ? formatInr(i.annualNetAmount) : '—',
      dues: i.isApplicable ? String(i.dueCount) : '—',
      // real payments: summed from the item's installments on the server, so a payment or a void shows here too
      paid: i.dueCount > 0 || i.totalPaid > 0 ? formatInr(i.totalPaid) : '—',
      outstanding: i.dueCount > 0 || i.totalPaid > 0 ? formatInr(Math.max(i.totalDue - i.totalPaid, 0)) : '—',
      nextDue: i.isApplicable && i.nextDueDate ? formatDate(i.nextDueDate) : '—',
      isTransport: i.source === 'TRANSPORT',
      areaName: i.areaName ?? '',
    })),
  );

  protected readonly dueRows = computed<FeeDueRow[]>(() =>
    (this.dues()?.dues ?? []).map((d) => ({
      feeDueId: d.feeDueId,
      dueDate: formatDate(d.dueDate),
      feeTypeName: d.source === 'BACKDATED' ? `${d.feeTypeName} (back-dated)` : d.feeTypeName,
      amountDue: formatInr(d.amountDue),
      amountPaid: formatInr(d.amountPaid),
      status: d.status,
    })),
  );

  protected readonly yearTotal = computed(() => (this.items() ? formatInr(this.items()!.annualNetTotal) : ''));

  protected readonly dueSummary = computed(() => {
    const d = this.dues();
    if (!d) return null;
    return { total: formatInr(d.totalDue), paid: formatInr(d.totalPaid), outstanding: formatInr(d.outstanding), overdue: formatInr(d.overdueAmount), overdueCount: d.overdueCount, earlier: (d.outstandingEarlierYears ?? 0) > 0 ? formatInr(d.outstandingEarlierYears ?? 0) : null, earlierYears: (d.earlierYears ?? []).map((y) => `${y.academicYearName}: ${formatInr(y.outstanding)}`) };
  });

  /** The example under the plan dropdown: what happens when the chosen plan starts part-way through a billing cycle. */
  protected readonly planValue = toSignal(this.planControl.valueChanges, { initialValue: this.planControl.value });
  protected readonly midCycleHint = computed(() => {
    const item = this.editing();
    if (!item) return null;
    const option = item.allowedPlans.find((o) => o.code === this.planValue());
    return option ? midCycleExample(option.code, option.installmentsPerCycle, item.netAmount) : null;
  });

  protected readonly editPlanOptions = computed<SelectOption[]>(() =>
    (this.editing()?.allowedPlans ?? []).map((p) => ({ label: p.name, value: p.code })),
  );
  protected readonly describeValue = describeValue;

  // ---- assign dialog
  protected readonly assignOpen = signal(false);
  protected readonly showOtherClasses = signal(false);
  protected readonly structureControl = new FormControl('', { nonNullable: true, validators: [Validators.required] });
  protected readonly structureError = signal<string | undefined>(undefined);

  protected readonly lineRows = computed<StudentFeeLineRow[]>(() =>
    (this.fees()?.lines ?? []).map((l) => ({
      feeTypeName: l.feeTypeName,
      frequencyName: l.frequencyName,
      amount: formatInr(l.amount),
      discount: l.discount > 0 ? '− ' + formatInr(l.discount) : '—',
      netAmount: formatInr(l.netAmount),
    })),
  );

  protected readonly totals = computed(() =>
    (this.fees()?.totals ?? []).map((t) => ({
      frequencyName: t.frequencyName,
      gross: formatInr(t.gross),
      concession: t.concession > 0 ? '− ' + formatInr(t.concession) : '—',
      net: formatInr(t.netPayable),
    })),
  );

  /** Structures offered for assigning: the student's own class first/only, unless "other classes" is ticked. */
  protected readonly structureOptions = computed<SelectOption[]>(() => {
    const f = this.fees();
    if (!f) return [];
    const mine = (f.availableStructures ?? []).filter((s) => s.classId === f.classId);
    const list = this.showOtherClasses() ? f.availableStructures : mine;
    return list.map((s) => ({ label: this.showOtherClasses() ? `${s.className} — ${s.structureName}` : s.structureName, value: String(s.feeStructureId) }));
  });

  protected readonly hasOtherClassStructures = computed(() => {
    const f = this.fees();
    return !!f && f.availableStructures.some((s) => s.classId !== f.classId);
  });

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    if (this.feesLocked()) {
      this.loading.set(false);
      this.loadPayments();
      return;
    }
    this.loading.set(true);
    this.loadFailed.set(false);
    this.students
      .getFees(this.studentId())
      .pipe(finalize(() => this.loading.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (f) => {
          this.fees.set(f);
          this.loadBilling(f);
        },
        error: () => this.loadFailed.set(true), // already toasted by the interceptor
      });
  }

  /** The student's fee items and installments (only meaningful once a fee structure is assigned). */
  private loadBilling(f: StudentFees | null = this.fees()): void {
    this.loadPayments();
    if (!f?.feeStructureId) {
      this.items.set(null);
      this.dues.set(null);
      // no structure for this year yet, but the student can still owe money from an earlier year: show and allow paying that
      this.students.getFeeDues(this.studentId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (d) => this.dues.set((d?.earlierDues ?? []).length > 0 ? d : null),
        error: () => undefined,
      });
      return;
    }
    this.billingFailed.set(false);
    forkJoin({ items: this.students.getFeeItems(this.studentId()), dues: this.students.getFeeDues(this.studentId()) })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.items.set(r.items);
          this.dues.set(r.dues);
        },
        error: () => this.billingFailed.set(true), // already toasted by the interceptor
      });
  }

  private loadRefunds(): void {
    if (!this.canSeeRefunds()) return;
    this.finance
      .refundsOf(this.studentId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (p) => this.refunds.set(p?.items ?? []), error: () => undefined }); // already toasted by the interceptor
  }

  protected openRefund(row: PaymentRow): void {
    this.refunding.set({ paymentId: row.paymentId, receiptNumber: row.receiptNumber, total: row.total, refundable: row.refundable });
  }

  protected refundSaved(): void {
    this.refunding.set(null);
    this.loadRefunds();
  }

  protected refundVoided(): void {
    this.voidingRefund.set(null);
    this.loadRefunds();
  }

  private loadPayments(): void {
    this.paymentsFailed.set(false);
    this.loadRefunds();
    this.students
      .getPayments(this.studentId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => this.payments.set(p),
        error: () => this.paymentsFailed.set(true), // already toasted by the interceptor
      });
  }

  // ---- collect a payment / reopen a receipt
  protected openCollect(): void {
    this.collectOpen.set(true);
  }

  protected onRecorded(receipt: FeeReceipt): void {
    this.collectOpen.set(false);
    this.receipt.set({ data: receipt, justPaid: true });
    this.toast.success(`Payment recorded. Receipt ${receipt.receiptNumber}.`);
    this.refreshAfterPaymentChange();   // the installments' statuses and the items' totals move
    this.loadPayments();
  }

  protected viewReceipt(row: PaymentRow): void {
    if (this.receiptLoading() !== null) return;
    this.receiptLoading.set(row.paymentId);
    this.students
      .getReceipt(row.paymentId)
      .pipe(finalize(() => this.receiptLoading.set(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => this.receipt.set({ data: r, justPaid: false }),
        error: () => undefined, // already toasted by the interceptor
      });
  }

  protected openVoid(row: PaymentRow): void {
    this.voidReasonControl.reset('');
    this.voiding.set(row);
  }

  protected submitVoid(): void {
    const row = this.voiding();
    const reason = this.voidReasonControl.value.trim();
    if (!row || !reason || this.busy()) return;
    this.busy.set(true);
    this.students
      .voidPayment(row.paymentId, reason)
      .pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.voiding.set(null);
          this.toast.success(`Receipt ${row.receiptNumber} voided.`);
          this.loadPayments();
          this.refreshAfterPaymentChange(); // the installments it had paid go back to Overdue / Pending
        },
        error: () => undefined, // the server's reason is toasted by the interceptor; the dialog stays open
      });
  }

  // ---- edit one fee item (frequency / applicability)
  protected openEdit(row: FeeItemRow): void {
    const item = this.items()?.items.find((i) => i.studentFeeItemId === row.studentFeeItemId);
    if (!item) return;
    this.planControl.setValue(item.installmentPlan);
    this.applicableControl.setValue(item.isApplicable);
    this.editing.set(item);
  }

  protected submitEdit(): void {
    const item = this.editing();
    if (!item || this.busy()) return;
    const body: { installmentPlan?: string; isApplicable?: boolean } = {};
    if (this.planControl.value !== item.installmentPlan) body.installmentPlan = this.planControl.value;
    if (this.applicableControl.value !== item.isApplicable) body.isApplicable = this.applicableControl.value;
    if (Object.keys(body).length === 0) {
      this.editing.set(null);
      return;
    }
    this.busy.set(true);
    this.students
      .updateFeeItem(this.studentId(), item.studentFeeItemId, body)
      .pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (r) => {
          this.items.set(r);
          this.editing.set(null);
          this.toast.success('Fee item updated. Unpaid installments were regenerated.');
          this.refreshAfterChange();
        },
        error: () => undefined, // the server's reason is toasted by the interceptor; the dialog stays open
      });
  }

  /** The schedule and the concession-adjusted totals both move when an item changes. */
  private refreshAfterChange(): void {
    this.students
      .getFees(this.studentId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (f) => this.fees.set(f), error: () => undefined });
    this.students
      .getFeeDues(this.studentId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (d) => this.dues.set(d), error: () => undefined });
  }

  /** A payment or a void moves each fee item's Paid / Outstanding (summed from its installments on the server). */
  private refreshAfterPaymentChange(): void {
    this.refreshAfterChange();
    this.students
      .getFeeItems(this.studentId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (i) => this.items.set(i), error: () => undefined });
  }

  protected appliesTo(c: StudentFeeConcession): string {
    return c.applicableFeeTypeName ?? 'All fee heads';
  }

  // ---- assign
  protected openAssign(): void {
    this.structureControl.reset('');
    this.structureError.set(undefined);
    this.showOtherClasses.set(false);
    this.assignOpen.set(true);
  }

  protected submitAssign(): void {
    if (this.busy()) return;
    if (this.structureControl.invalid) {
      this.structureError.set('Select a fee structure');
      return;
    }
    this.run(this.students.assignFeeStructure(this.studentId(), Number(this.structureControl.value)), 'Fee structure assigned.', () => this.assignOpen.set(false));
  }

  // ---- concessions: existing assignments are shown read-only (a School Admin can remove one); new ones are chosen when collecting a payment
  protected async removeConcession(c: StudentFeeConcession): Promise<void> {
    const ok = await this.confirmDialog.confirm({
      title: 'Remove concession?',
      message: `"${c.concessionName}" will be removed from this student and the net payable will go back up.`,
      confirmText: 'Remove',
      variant: 'danger',
    });
    if (!ok) return;
    this.run(this.students.removeConcession(this.studentId(), c.concessionId, c.academicYearId), 'Concession removed.');
  }

  private run(request$: Observable<StudentFees>, success: string, after?: () => void): void {
    this.busy.set(true);
    request$.pipe(finalize(() => this.busy.set(false)), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (f) => {
        this.fees.set(f);
        after?.();
        this.toast.success(success);
        this.loadBilling(f); // a new structure / concession changes the items and the installments
      },
      error: () => undefined, // the server's reason is toasted by the interceptor; the dialog stays open
    });
  }
}
