import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, InputComponent, ModalComponent, SelectComponent, SelectOption, TextareaComponent } from '../../../../shared/components';
import { FINANCE_MODES, FinanceCategory, FinanceEntry, FinanceKind, FinanceVehicle, localToday } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';

/**
 * Adds an expense or an other income. With `entry`, edits the only things that can change on a saved one (description, reference and, for an
 * expense, the vehicle): amount, date, mode and category are corrected by voiding and entering again.
 */
@Component({
  selector: 'app-finance-entry-modal',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, ModalComponent, SelectComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .form { display: flex; flex-direction: column; gap: var(--space-4); }
    .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--space-4); }
    .note { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); }
  `,
  template: `
    <app-modal [title]="title()" [dismissible]="!saving()" (closed)="close()">
      <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (entry(); as e) {
          <p class="note">{{ e.voucherNumber }}: to change the amount, date, mode or category, void this entry and enter it again.</p>
        } @else {
          <div class="row">
            <app-input label="Date" type="date" [required]="true" formControlName="date" [errorText]="error('date', 'Choose a date, not in the future')" />
            <app-select label="Category" [required]="true" placeholder="Select…" [options]="categoryOptions()" formControlName="categoryId" [errorText]="error('categoryId', 'Choose a category')" />
          </div>
          <div class="row">
            <app-input label="Amount (₹)" type="number" [required]="true" formControlName="amount" [errorText]="error('amount', 'Enter an amount greater than zero')" />
            <app-select label="Payment mode" [required]="true" placeholder="Select…" [options]="modes" formControlName="paymentMode" [errorText]="error('paymentMode', 'Choose a payment mode')" />
          </div>
          <app-input [label]="kind() === 'EXPENSE' ? 'Paid to' : 'Received from'" placeholder="Optional" formControlName="party" />
        }
        @if (vehicleOptions().length > 1) {
          <app-select label="Vehicle" [options]="vehicleOptions()" formControlName="vehicleId" />
        }
        <app-textarea label="Description" [required]="true" [rows]="2" [maxLength]="1000" formControlName="description" [errorText]="error('description', 'Description is required')" />
        <app-input label="Reference" placeholder="Optional: bill, cheque or transaction number" formControlName="reference" />
      </form>
      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="close()">Cancel</app-button>
        <app-button [disabled]="saving()" (click)="submit()">{{ saving() ? 'Saving…' : 'Save' }}</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class FinanceEntryModalComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);

  readonly kind = input.required<FinanceKind>();
  readonly categories = input<FinanceCategory[]>([]);
  readonly entry = input<FinanceEntry | null>(null);
  /** Given for expenses when the school has Transport; empty = no vehicle field. */
  readonly vehicles = input<FinanceVehicle[]>([]);
  readonly saved = output<void>();
  readonly closed = output<void>();

  protected readonly modes: SelectOption[] = FINANCE_MODES.map((m) => ({ label: m, value: m }));
  protected readonly categoryOptions = computed<SelectOption[]>(() => this.categories().filter((c) => c.isActive).map((c) => ({ label: c.categoryName, value: String(c.categoryId) })));
  /** Retired vehicles stay listed: an old bill may be for one. */
  protected readonly vehicleOptions = computed<SelectOption[]>(() => [
    { label: 'Not for a vehicle', value: '' },
    ...this.vehicles().map((v) => ({ label: `${v.vehicleLabel} (${v.registrationNumber})${v.isActive ? '' : ', inactive'}`, value: String(v.vehicleId) })),
  ]);
  protected readonly title = computed(() => `${this.entry() ? 'Edit' : 'Add'} ${this.kind() === 'EXPENSE' ? 'expense' : 'income'}`);
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  /** One per dialog: pressing Save again after a lost answer returns the entry already saved. */
  private readonly requestId = crypto.randomUUID();

  protected readonly form = new FormGroup({
    date: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    categoryId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    amount: new FormControl<number | string | null>(null, { validators: [Validators.required, Validators.min(0.01)] }),
    paymentMode: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    party: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(200)] }),
    vehicleId: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/)] }),
    reference: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
  });

  ngOnInit(): void {
    const e = this.entry();
    if (!e) {
      this.form.patchValue({ date: localToday() });
      return;
    }
    for (const name of ['date', 'categoryId', 'amount', 'paymentMode', 'party'] as const) this.form.controls[name].disable();
    // the saved vehicle is sent back even when the field is hidden, so editing never drops it
    this.form.patchValue({ description: e.description, reference: e.reference ?? '', vehicleId: e.vehicleId ? String(e.vehicleId) : '' });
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
    const description = v.description.trim();
    const reference = v.reference.trim() || null;
    const vehicleId = v.vehicleId ? Number(v.vehicleId) : null;
    const e = this.entry();
    const call = e
      ? this.service.editEntry(this.kind(), e.entryId, description, reference, vehicleId)
      : this.service.addEntry(this.kind(), {
          date: v.date, categoryId: Number(v.categoryId), amount: Number(v.amount), paymentMode: v.paymentMode,
          party: v.party.trim() || null, vehicleId, description, reference, requestId: this.requestId,
        });
    this.saving.set(true);
    call.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (r) => {
        this.toast.success(`${r.voucherNumber} saved.`);
        this.saved.emit();
        this.closed.emit();
      },
      error: () => undefined, // the server's reason is toasted by the interceptor
    });
  }
}
