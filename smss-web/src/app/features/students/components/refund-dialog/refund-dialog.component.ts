import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, InputComponent, ModalComponent, SelectComponent, SelectOption, TextareaComponent } from '../../../../shared/components';
import { FINANCE_MODES, localToday } from '../../../finance/models/finance.model';
import { SchoolFinanceService } from '../../../finance/services/finance.service';

/** What the dialog needs to know about the payment being refunded. */
export interface RefundablePayment {
  paymentId: number;
  receiptNumber: string;
  /** The payment's total, and what can still be refunded of it (total minus its active refunds). */
  total: number;
  refundable: number;
}

/**
 * Refund (part of) one fee payment. School Admin only (the server checks). It is money paid back: it does NOT change the student's dues or the receipt, so
 * if the fee should be owed again the right action is to void the payment and collect it again. The server holds the cap; the figure here is only a guide.
 */
@Component({
  selector: 'app-refund-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, ModalComponent, SelectComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .form { display: flex; flex-direction: column; gap: var(--space-4); }
    .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--space-4); }
    .note { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); }
  `,
  template: `
    <app-modal [title]="'Refund receipt ' + payment().receiptNumber" [dismissible]="!saving()" (closed)="close()">
      <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="note" data-note="cap">Paid {{ inr(payment().total) }}. Up to <strong>{{ inr(payment().refundable) }}</strong> can still be refunded.</p>
        <div class="row">
          <app-input label="Refund amount (₹)" type="number" [required]="true" formControlName="amount" [errorText]="error('amount', amountError())" />
          <app-input label="Date" type="date" [required]="true" formControlName="date" [errorText]="error('date', 'Choose a date, not in the future')" />
        </div>
        <div class="row">
          <app-select label="Paid back by" [required]="true" placeholder="Select…" [options]="modes" formControlName="paymentMode" [errorText]="error('paymentMode', 'Choose a payment mode')" />
          <app-input label="Reference" placeholder="Optional: cheque or transaction number" formControlName="reference" />
        </div>
        <app-textarea label="Reason" [required]="true" [rows]="2" [maxLength]="500" formControlName="reason" [errorText]="error('reason', 'A reason is required')" />
        <p class="note">A refund is money paid back. It does not change the receipt or what the student owes. To make the fee payable again, void the payment and collect it again.</p>
      </form>
      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="close()">Cancel</app-button>
        <app-button [disabled]="saving()" (click)="submit()">{{ saving() ? 'Saving…' : 'Refund' }}</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class RefundDialogComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);

  readonly payment = input.required<RefundablePayment>();
  readonly saved = output<void>();
  readonly closed = output<void>();

  protected readonly inr = formatInr;
  protected readonly modes: SelectOption[] = FINANCE_MODES.map((m) => ({ label: m, value: m }));
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  /** One per dialog: pressing Refund again after a lost answer returns the refund already saved, never a second one. */
  private readonly requestId = crypto.randomUUID();

  protected readonly form = new FormGroup({
    amount: new FormControl<number | string | null>(null, { validators: [Validators.required, Validators.min(0.01)] }),
    date: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    paymentMode: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    reference: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    reason: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
  });

  protected readonly amountError = computed(() => `Enter an amount from 0.01 up to ${formatInr(this.payment().refundable)}`);

  ngOnInit(): void {
    this.form.patchValue({ date: localToday() });
    this.form.controls.amount.addValidators(Validators.max(this.payment().refundable));
  }

  protected error(name: keyof typeof this.form.controls, text: string): string | undefined {
    return this.submitted() && this.form.controls[name].invalid ? text : undefined;
  }

  protected close(): void {
    if (!this.saving()) this.closed.emit();
  }

  protected submit(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.service
      .refund(this.payment().paymentId, { amount: Number(v.amount), date: v.date, paymentMode: v.paymentMode, reference: v.reference.trim() || null, reason: v.reason.trim(), requestId: this.requestId })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (r) => {
          this.toast.success(`${r.voucherNumber} saved.`);
          this.saved.emit();
          this.closed.emit();
        },
        error: () => undefined, // the server's reason is toasted by the interceptor; the dialog stays open
      });
  }
}
