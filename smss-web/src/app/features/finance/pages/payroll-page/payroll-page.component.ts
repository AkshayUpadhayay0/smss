import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ROLES } from '../../../../core/config/route-roles';
import { AuthService } from '../../../../core/services/auth.service';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, CardComponent, PageHeaderComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { VoidReasonModalComponent } from '../../../company-finance/components/void-reason-modal/void-reason-modal.component';
import { PaySalaryModalComponent } from '../../components/pay-salary-modal/pay-salary-modal.component';
import { SalaryRevisionModalComponent } from '../../components/salary-revision-modal/salary-revision-modal.component';
import { SalarySlipModalComponent } from '../../components/salary-slip-modal/salary-slip-modal.component';
import { MONTH_NAMES, PayrollMonth, PayrollRow, PayrollStatus, SalaryPayment } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';
import { payrollCsv } from '../../utils/finance-ledger-csv';
import { downloadCsv } from '../../utils/finance-report-csv';

const STATUS_LABEL: Record<PayrollStatus, string> = { Paid: 'Paid', Unpaid: 'Unpaid', NotSet: 'Salary not set', Blocked: 'Blocked' };
const STATUS_TONE: Record<PayrollStatus, string> = { Paid: 'green', Unpaid: 'yellow', NotSet: 'gray', Blocked: 'red' };

/** One month's salaries (School Admin and Accountant). What may be paid or voided is decided by the server (canPay / canVoid). */
@Component({
  selector: 'app-payroll-page',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, PageHeaderComponent, SelectComponent, PaySalaryModalComponent, SalaryRevisionModalComponent, SalarySlipModalComponent, VoidReasonModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './payroll-page.component.scss',
  templateUrl: './payroll-page.component.html',
})
export class PayrollPageComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthService);

  /** Only a School Admin revises salaries. */
  protected readonly canRevise = computed(() => this.auth.currentUserRoles().includes(ROLES.SCHOOL_ADMIN));
  protected readonly breadcrumbs = [{ label: 'Finance' }, { label: 'Payroll' }];
  protected readonly inr = formatInr;
  protected readonly fmt = formatDate;
  protected readonly label = STATUS_LABEL;
  protected readonly tone = STATUS_TONE;

  private readonly now = new Date();
  protected readonly monthOptions: SelectOption[] = MONTH_NAMES.map((name, i) => ({ label: name, value: String(i + 1) }));
  protected readonly yearOptions: SelectOption[] = [0, 1, 2, 3, 4].map((back) => ({ label: String(this.now.getFullYear() - back), value: String(this.now.getFullYear() - back) }));
  protected readonly monthControl = new FormControl(String(this.now.getMonth() + 1), { nonNullable: true });
  protected readonly yearControl = new FormControl(String(this.now.getFullYear()), { nonNullable: true });

  protected readonly data = signal<PayrollMonth | null>(null);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly payable = computed(() => (this.data()?.rows ?? []).filter((r) => r.canPay));
  protected readonly allSelected = computed(() => this.payable().length > 0 && this.payable().every((r) => this.selected().has(r.employeeId)));
  /** The pay dialog: its people and the month they were picked in. */
  protected readonly paying = signal<{ rows: PayrollRow[]; month: number; year: number } | null>(null);
  protected readonly revising = signal<PayrollRow | null>(null);
  protected readonly voiding = signal<{ row: PayrollRow; payment: SalaryPayment } | null>(null);
  protected readonly voidBusy = signal(false);
  /** The paid salary whose slip is open. */
  protected readonly slip = signal<number | null>(null);
  private request?: Subscription;

  ngOnInit(): void {
    for (const control of [this.monthControl, this.yearControl]) control.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load());
    this.load();
  }

  protected load(): void {
    this.request?.unsubscribe(); // a slow answer for the previous month must not replace this one
    this.selected.set(new Set());
    this.data.set(null);
    this.failed.set(false);
    this.loading.set(true);
    this.request = this.service
      .payroll(Number(this.monthControl.value), Number(this.yearControl.value))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.data.set(d);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  protected exportCsv(payroll: PayrollMonth): void {
    downloadCsv(payrollCsv(payroll), `payroll-${payroll.year}-${String(payroll.month).padStart(2, '0')}`);
  }

  protected toggle(employeeId: string): void {
    const next = new Set(this.selected());
    if (!next.delete(employeeId)) next.add(employeeId);
    this.selected.set(next);
  }

  protected toggleAll(): void {
    // at most 200 at a time (the server's limit)
    this.selected.set(this.allSelected() ? new Set() : new Set(this.payable().slice(0, 200).map((r) => r.employeeId)));
  }

  protected pay(rows: PayrollRow[]): void {
    const d = this.data();
    if (d && rows.length) this.paying.set({ rows, month: d.month, year: d.year });
  }

  protected paySelected(): void {
    this.pay(this.payable().filter((r) => this.selected().has(r.employeeId)));
  }

  protected onRevised(): void {
    this.revising.set(null);
    this.load();
  }

  protected confirmVoid(reason: string): void {
    const target = this.voiding();
    if (!target) return;
    this.voidBusy.set(true);
    this.service
      .voidPayment(target.payment.salaryPaymentId, reason)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (p) => {
          this.voidBusy.set(false);
          this.toast.success(`${p.voucherNumber} voided.`);
          this.voiding.set(null);
          this.load();
        },
        error: () => this.voidBusy.set(false),
      });
  }
}
