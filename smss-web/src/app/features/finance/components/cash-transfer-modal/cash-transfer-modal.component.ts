import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, InputComponent, ModalComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { TransferDirection, localToday } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';

/** Cash taken to the bank, or brought from it. */
@Component({
  selector: 'app-cash-transfer-modal',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, ModalComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .form { display: flex; flex-direction: column; gap: var(--space-4); }
    .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--space-4); }
  `,
  template: `
    <app-modal title="Bank deposit / withdrawal" [dismissible]="!saving()" (closed)="close()">
      <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <app-select label="What happened" [required]="true" placeholder="Select…" [options]="directions" formControlName="direction" [errorText]="error('direction', 'Choose one')" />
        <div class="row">
          <app-input label="Date" type="date" [required]="true" formControlName="date" [errorText]="error('date', 'Choose a date, not in the future')" />
          <app-input label="Amount (₹)" type="number" [required]="true" formControlName="amount" [errorText]="error('amount', 'Enter an amount greater than zero')" />
        </div>
        <app-input label="Reference" placeholder="Optional: slip or cheque number" formControlName="reference" />
        <app-input label="Note" placeholder="Optional" formControlName="note" />
      </form>
      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="close()">Cancel</app-button>
        <app-button [disabled]="saving()" (click)="submit()">{{ saving() ? 'Saving…' : 'Save' }}</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class CashTransferModalComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);

  /** The day the cash book is showing. */
  readonly date = input('');
  readonly saved = output<void>();
  readonly closed = output<void>();

  protected readonly directions: SelectOption[] = [{ label: 'Cash deposited to bank', value: 'CASH_TO_BANK' }, { label: 'Cash withdrawn from bank', value: 'BANK_TO_CASH' }];
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  private readonly requestId = crypto.randomUUID();

  protected readonly form = new FormGroup({
    direction: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    date: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    amount: new FormControl<number | string | null>(null, { validators: [Validators.required, Validators.min(0.01)] }),
    reference: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    note: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
  });

  ngOnInit(): void {
    this.form.patchValue({ date: this.date() || localToday() });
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
      .addTransfer({ date: v.date, direction: v.direction as TransferDirection, amount: Number(v.amount), reference: v.reference.trim() || null, note: v.note.trim() || null, requestId: this.requestId })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (t) => {
          this.toast.success(`${t.voucherNumber} saved.`);
          this.saved.emit();
          this.closed.emit();
        },
        error: () => undefined,
      });
  }
}
