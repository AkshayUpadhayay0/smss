import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, InputComponent, ModalComponent } from '../../../../shared/components';
import { FinanceSettings, localToday } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';

/** The cash in hand at the start of a day; the cash book counts from it. School Admin only. */
@Component({
  selector: 'app-opening-balance-modal',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .form { display: flex; flex-direction: column; gap: var(--space-4); }
    .note { margin: 0; font-size: var(--text-sm); color: var(--color-text-muted); }
  `,
  template: `
    <app-modal title="Opening balance" [dismissible]="!saving()" (closed)="close()">
      <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="note">Cash in hand at the start of the date. Changing it changes the balance of every later day.</p>
        <app-input label="Date" type="date" [required]="true" formControlName="openingDate" [errorText]="error('openingDate', 'Choose a date, not in the future')" />
        <app-input label="Cash in hand (₹)" type="number" [required]="true" formControlName="openingCash" [errorText]="error('openingCash', 'Enter 0 or more')" />
      </form>
      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="close()">Cancel</app-button>
        <app-button [disabled]="saving()" (click)="submit()">{{ saving() ? 'Saving…' : 'Save' }}</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class OpeningBalanceModalComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);

  readonly settings = input.required<FinanceSettings>();
  readonly saved = output<void>();
  readonly closed = output<void>();

  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly form = new FormGroup({
    openingDate: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    openingCash: new FormControl<number | string | null>(null, { validators: [Validators.required, Validators.min(0)] }),
  });

  ngOnInit(): void {
    this.form.patchValue({ openingDate: this.settings().openingDate ?? localToday(), openingCash: this.settings().openingCash ?? null });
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
      .saveSettings(Number(v.openingCash), v.openingDate)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toast.success('Opening balance saved.');
          this.saved.emit();
          this.closed.emit();
        },
        error: () => undefined,
      });
  }
}
