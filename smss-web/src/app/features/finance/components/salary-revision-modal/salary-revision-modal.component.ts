import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, InputComponent, ModalComponent, TextareaComponent } from '../../../../shared/components';
import { EmployeeSalary } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';

/** A new salary from a date (School Admin). Earlier revisions stay as they are: a revision is never edited. */
@Component({
  selector: 'app-salary-revision-modal',
  imports: [ReactiveFormsModule, ButtonComponent, InputComponent, ModalComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `.form { display: flex; flex-direction: column; gap: var(--space-4); }`,
  template: `
    <app-modal [title]="'Salary: ' + employeeName()" [dismissible]="!saving()" (closed)="closed.emit()">
      <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <app-input label="Monthly salary (₹)" type="number" [required]="true" formControlName="monthlyAmount"
          [errorText]="submitted() && form.controls.monthlyAmount.invalid ? 'Enter an amount greater than zero' : undefined" />
        <app-input label="Effective from" type="date" formControlName="effectiveFrom"
          helpText="Left blank: the date of joining for a first salary, today for a later one." />
        <app-textarea label="Note" placeholder="Optional" [rows]="2" [maxLength]="500" formControlName="note" />
      </form>
      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="closed.emit()">Cancel</app-button>
        <app-button [disabled]="saving()" (click)="submit()">{{ saving() ? 'Saving…' : 'Save salary' }}</app-button>
      </ng-container>
    </app-modal>
  `,
})
export class SalaryRevisionModalComponent {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);

  readonly employeeId = input.required<string>();
  readonly employeeName = input.required<string>();
  readonly saved = output<EmployeeSalary>();
  readonly closed = output<void>();

  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly form = new FormGroup({
    monthlyAmount: new FormControl<number | string | null>(null, { validators: [Validators.required, Validators.min(0.01)] }),
    effectiveFrom: new FormControl('', { nonNullable: true }),
    note: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
  });

  protected submit(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.service
      .addSalary(this.employeeId(), { monthlyAmount: Number(v.monthlyAmount), effectiveFrom: v.effectiveFrom || null, note: v.note.trim() || null })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (salary) => {
          this.toast.success('Salary saved.');
          this.saved.emit(salary);
        },
        error: () => undefined, // the server's reason is toasted by the interceptor
      });
  }
}
