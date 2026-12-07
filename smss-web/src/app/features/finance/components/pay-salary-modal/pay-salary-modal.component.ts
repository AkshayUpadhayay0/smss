import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, InputComponent, ModalComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { BulkPayResult, MONTH_NAMES, PAYMENT_MODES, PayItem, PaymentHeader, PayrollRow, localToday } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';

interface Line {
  row: PayrollRow;
  amount: FormControl<number | string | null>;
  note: FormControl<string>;
}

/**
 * Marks one or several salaries paid for a month. The amount starts at the salary and may be changed with a note (there is no automatic pro-rating).
 * With several, each is its own record: the dialog then shows what happened to every one of them.
 */
@Component({
  selector: 'app-pay-salary-modal',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, ModalComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .form { display: flex; flex-direction: column; gap: var(--space-4); }
    .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: var(--space-4); }
    .line { border-top: 1px solid var(--color-border); padding-top: var(--space-3); }
    .line p { margin: 0 0 var(--space-2); font-size: var(--text-sm); }
    ul { margin: 0; padding-left: var(--space-5); }
    .bad { color: var(--color-danger); }
  `,
  template: `
    <app-modal [title]="'Mark salary paid: ' + period()" [dismissible]="!saving()" (closed)="close()">
      @if (result(); as r) {
        <p><strong>{{ r.paidCount }} marked paid, {{ r.failedCount }} not paid.</strong></p>
        <ul>
          @for (x of r.results; track x.employeeId) {
            <li [class.bad]="!x.paid">{{ nameOf(x.employeeId) }}: {{ x.paid ? 'paid, voucher ' + x.voucherNumber : x.message }}</li>
          }
        </ul>
      } @else {
        <form class="form" [formGroup]="header" (ngSubmit)="submit()" novalidate>
          <div class="row">
            <app-input label="Payment date" type="date" [required]="true" formControlName="paymentDate"
              [errorText]="submitted() && header.controls.paymentDate.invalid ? 'Choose the payment date' : undefined" />
            <app-select label="Payment mode" [required]="true" placeholder="Select…" [options]="modes" formControlName="paymentMode"
              [errorText]="submitted() && header.controls.paymentMode.invalid ? 'Choose a payment mode' : undefined" />
          </div>
          <app-input label="Reference" placeholder="Optional: cheque or transaction number" formControlName="reference" />
          @for (line of lines; track line.row.employeeId) {
            <div class="line">
              <p><strong>{{ line.row.employeeName }}</strong> · salary {{ inr(line.row.salaryAmount ?? 0) }}@for (n of line.row.notices; track n) { · {{ n }} }</p>
              <div class="row">
                <app-input label="Amount (₹)" type="number" [required]="true" [formControl]="line.amount"
                  [errorText]="submitted() && line.amount.invalid ? 'Enter an amount greater than zero' : undefined" />
                <app-input label="Note" [formControl]="line.note" helpText="Needed if the amount differs from the salary."
                  [errorText]="submitted() && needsNote(line) ? 'Say why the amount is different' : undefined" />
              </div>
            </div>
          }
        </form>
      }
      <ng-container modal-footer>
        @if (result()) {
          <app-button (click)="close()">Close</app-button>
        } @else {
          <app-button variant="secondary" [disabled]="saving()" (click)="close()">Cancel</app-button>
          <app-button [disabled]="saving()" (click)="submit()">{{ saving() ? 'Saving…' : lines.length > 1 ? 'Mark ' + lines.length + ' paid' : 'Mark paid' }}</app-button>
        }
      </ng-container>
    </app-modal>
  `,
})
export class PaySalaryModalComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);

  readonly rows = input.required<PayrollRow[]>();
  readonly month = input.required<number>();
  readonly year = input.required<number>();
  /** Something was paid: the list should reload. */
  readonly saved = output<void>();
  readonly closed = output<void>();

  protected readonly inr = formatInr;
  protected readonly modes: SelectOption[] = PAYMENT_MODES.map((m) => ({ label: m, value: m }));
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly result = signal<BulkPayResult | null>(null);
  protected lines: Line[] = [];
  /** The people in THIS dialog: the list behind reloads after saving, but the results must still name them. */
  private picked: PayrollRow[] = [];

  protected readonly header = new FormGroup({
    paymentDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    paymentMode: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    reference: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
  });

  ngOnInit(): void {
    this.picked = this.rows();
    this.header.patchValue({ paymentDate: localToday() });
    this.lines = this.picked.map((row) => ({
      row,
      amount: new FormControl<number | string | null>(row.salaryAmount ?? null, { validators: [Validators.required, Validators.min(0.01)] }),
      note: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
    }));
  }

  protected period(): string {
    return `${MONTH_NAMES[this.month() - 1]} ${this.year()}`;
  }

  protected nameOf(employeeId: string): string {
    return this.picked.find((r) => r.employeeId === employeeId)?.employeeName ?? employeeId;
  }

  protected needsNote(line: Line): boolean {
    return Number(line.amount.value) !== line.row.salaryAmount && !line.note.value.trim();
  }

  protected close(): void {
    if (!this.saving()) this.closed.emit();
  }

  protected submit(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    this.header.markAllAsTouched();
    if (this.header.invalid || this.lines.some((l) => l.amount.invalid || l.note.invalid || this.needsNote(l))) return;

    const v = this.header.getRawValue();
    const header: PaymentHeader = { month: this.month(), year: this.year(), paymentDate: v.paymentDate, paymentMode: v.paymentMode, reference: v.reference.trim() || null };
    const items: PayItem[] = this.lines.map((l) => ({ employeeId: l.row.employeeId, amount: Number(l.amount.value), differenceNote: l.note.value.trim() || null }));

    this.saving.set(true);
    if (items.length === 1) {
      this.service
        .pay(header, items[0])
        .pipe(finalize(() => this.saving.set(false)))
        .subscribe({
          next: (p) => {
            this.toast.success(`Salary marked paid. Voucher ${p.voucherNumber}.`);
            this.saved.emit();
            this.closed.emit();
          },
          error: () => undefined, // the server's reason is toasted by the interceptor
        });
    } else {
      this.service
        .payBulk(header, items)
        .pipe(finalize(() => this.saving.set(false)))
        .subscribe({
          next: (r) => {
            this.result.set(r);
            this.saved.emit();
          },
          error: () => undefined,
        });
    }
  }
}
