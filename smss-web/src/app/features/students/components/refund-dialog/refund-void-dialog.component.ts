import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, ModalComponent, TextareaComponent } from '../../../../shared/components';
import { FeeRefund } from '../../../finance/models/finance.model';
import { SchoolFinanceService } from '../../../finance/services/finance.service';

/** Void a refund that was recorded by mistake (School Admin only, with a reason). The payment can then be refunded again, or voided. */
@Component({
  selector: 'app-refund-void-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, ModalComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `.form { display: flex; flex-direction: column; gap: var(--space-4); } p { margin: 0; }`,
  template: `
    <app-modal title="Void refund?" [dismissible]="!saving()" (closed)="close()">
      <div class="form">
        <p>
          Refund <strong>{{ refund().voucherNumber }}</strong> ({{ inr(refund().amount) }}, receipt {{ refund().receiptNumber }}) will be voided and no longer counts as money paid out.
          It stays in the history marked VOID, and its number is never reused.
        </p>
        <app-textarea label="Reason" [required]="true" placeholder="Why is this refund being voided?" [maxLength]="500" [formControl]="reason" />
      </div>
      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="close()">Cancel</app-button>
        <app-button variant="danger" [disabled]="!ready()" (click)="submit()">{{ saving() ? 'Voiding…' : 'Void refund' }}</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class RefundVoidDialogComponent {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);

  readonly refund = input.required<FeeRefund>();
  readonly done = output<void>();
  readonly closed = output<void>();

  protected readonly inr = formatInr;
  protected readonly saving = signal(false);
  protected readonly reason = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(500)] });
  private readonly reasonText = toSignal(this.reason.valueChanges, { initialValue: '' });
  protected readonly ready = computed(() => this.reasonText().trim().length > 0 && !this.saving());

  protected close(): void {
    if (!this.saving()) this.closed.emit();
  }

  protected submit(): void {
    const reason = this.reason.value.trim();
    if (!reason || this.saving()) return;
    this.saving.set(true);
    this.service
      .voidRefund(this.refund().refundId, reason)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toast.success(`${this.refund().voucherNumber} voided.`);
          this.done.emit();
          this.closed.emit();
        },
        error: () => undefined, // the server's reason is toasted by the interceptor; the dialog stays open
      });
  }
}
