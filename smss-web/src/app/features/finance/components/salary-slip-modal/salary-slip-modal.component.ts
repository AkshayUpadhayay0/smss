import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, ModalComponent } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { SalarySlip } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';
import { printSalarySlip, salaryMonth } from '../../utils/salary-slip-print';

/** One paid salary's slip, with Print / Save as PDF (the browser's own). The server refuses a voided payment, so this cannot print one. */
@Component({
  selector: 'app-salary-slip-modal',
  imports: [ButtonComponent, ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    dl { display: grid; grid-template-columns: max-content 1fr; gap: var(--space-2) var(--space-4); margin: 0; font-size: var(--text-sm); }
    dt { color: var(--color-text-muted); }
    dd { margin: 0; }
    p { margin: 0; color: var(--color-text-muted); }
  `,
  template: `
    <app-modal title="Salary slip" (closed)="closed.emit()">
      @if (slip(); as s) {
        <dl>
          <dt>School</dt><dd>{{ s.schoolName }}</dd>
          <dt>Employee</dt><dd>{{ s.employeeName }} ({{ s.employeeId }}) · {{ s.designationName }}</dd>
          <dt>Salary month</dt><dd>{{ month(s) }}</dd>
          <dt>Voucher</dt><dd>{{ s.voucherNumber }}</dd>
          <dt>Monthly salary</dt><dd>{{ inr(s.salaryAmount) }}</dd>
          <dt>Amount paid</dt><dd><strong>{{ inr(s.amount) }}</strong></dd>
          <dt>Paid on</dt><dd>{{ fmt(s.paymentDate) }} · {{ s.paymentMode }}</dd>
          @if (s.differenceNote) {
            <dt>Note</dt><dd>{{ s.differenceNote }}</dd>
          }
        </dl>
      } @else if (failed()) {
        <p role="alert">The salary slip could not be loaded.</p>
      } @else {
        <p role="status">Loading…</p>
      }
      <ng-container modal-footer>
        <app-button variant="secondary" (click)="closed.emit()">Close</app-button>
        <app-button [disabled]="!slip()" (click)="print()">Print / Save as PDF</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class SalarySlipModalComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly salaryPaymentId = input.required<number>();
  readonly closed = output<void>();

  protected readonly slip = signal<SalarySlip | null>(null);
  protected readonly failed = signal(false);
  protected readonly inr = formatInr;
  protected readonly fmt = formatDate;
  protected readonly month = salaryMonth;

  ngOnInit(): void {
    this.service
      .salarySlip(this.salaryPaymentId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (s) => this.slip.set(s), error: () => this.failed.set(true) });
  }

  protected print(): void {
    const s = this.slip();
    if (s && !printSalarySlip(s)) this.toast.error('Allow pop-ups for this site to print the salary slip.');
  }
}
