import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { ButtonComponent, InputComponent, ModalComponent } from '../../../../shared/components';
import { Period, PeriodRequest } from '../../models/timetable.model';
import { TimetableService } from '../../services/timetable.service';
import { shortTime } from '../timetable-grid/timetable-grid.component';

/** One bell-schedule slot: a numbered period, or a named break (Lunch), with its start / end time. Status is a row action on the list. */
@Component({
  selector: 'app-period-form-modal',
  imports: [ReactiveFormsModule, ModalComponent, ButtonComponent, InputComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [title]="(isEdit() ? 'Edit ' : 'Add ') + (isBreak() ? 'Break' : 'Period')" [dismissible]="!saving()" (closed)="closed.emit()">
      <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        @if (isBreak()) {
          <app-input label="Break name" [required]="true" placeholder="e.g. Lunch" formControlName="label" [errorText]="error('label')" />
        } @else {
          <app-input label="Period number" type="number" [required]="true" placeholder="e.g. 1" formControlName="periodNumber" [errorText]="error('periodNumber')" />
        }
        <app-input label="Start time" type="time" [required]="true" formControlName="startTime" [errorText]="error('startTime')" />
        <app-input label="End time" type="time" [required]="true" formControlName="endTime" [errorText]="error('endTime')" />
        <button type="submit" hidden tabindex="-1"></button>
      </form>

      <ng-container modal-footer>
        <app-button variant="secondary" [disabled]="saving()" (click)="closed.emit()">Cancel</app-button>
        <app-button [disabled]="saving()" (click)="submit()">{{ saving() ? 'Saving…' : isEdit() ? 'Update' : 'Create' }}</app-button>
      </ng-container>
    </app-modal>
  `,
  styles: `
    .form {
      display: flex;
      flex-direction: column;
      gap: var(--space-5);
    }
  `,
})
export class PeriodFormModalComponent implements OnInit {
  private readonly service = inject(TimetableService);
  private readonly toast = inject(ToastService);

  /** The period being edited, or null to create. */
  readonly period = input<Period | null>(null);
  /** Suggested number for a new period. */
  readonly nextNumber = input(1);
  /** What a NEW slot is (an existing one keeps its own type). */
  readonly kind = input<'PERIOD' | 'BREAK'>('PERIOD');
  /** Every slot of the schedule, to check that period numbers follow the clock (the server checks again). */
  readonly allSlots = input<Period[]>([]);
  readonly saved = output<Period>();
  readonly closed = output<void>();

  protected readonly isEdit = computed(() => this.period() !== null);
  protected readonly isBreak = computed(() => (this.period()?.slotType ?? this.kind()) === 'BREAK');
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);

  protected readonly form = new FormGroup(
    {
      periodNumber: new FormControl('', { nonNullable: true }),
      label: new FormControl('', { nonNullable: true }),
      startTime: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      endTime: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    },
    { validators: endAfterStart },
  );

  ngOnInit(): void {
    const p = this.period();
    const c = this.form.controls;
    // a break is named, a period is numbered: only the field that applies is required
    if (this.isBreak()) c.label.setValidators([Validators.required, Validators.maxLength(30)]);
    else c.periodNumber.setValidators([Validators.required, periodNumber]);
    if (p) this.form.patchValue({ periodNumber: p.periodNumber === null ? '' : String(p.periodNumber), label: p.label ?? '', startTime: shortTime(p.startTime), endTime: shortTime(p.endTime) });
    else if (!this.isBreak()) this.form.patchValue({ periodNumber: String(this.nextNumber()) });
    c.periodNumber.updateValueAndValidity();
    c.label.updateValueAndValidity();
  }

  protected error(name: 'periodNumber' | 'label' | 'startTime' | 'endTime'): string | undefined {
    const c = this.form.controls[name];
    if (!(c.touched || this.submitted())) return undefined;
    if (c.hasError('required')) return 'This field is required';
    if (c.hasError('number')) return 'Enter a whole number from 1 to 30';
    if (c.hasError('maxlength')) return 'At most 30 characters';
    if (name === 'endTime' && this.form.hasError('order')) return 'End time must be after the start time';
    if (name === 'startTime') return this.orderProblem();
    return undefined;
  }

  /** Mirrors the server's rule: among Active numbered periods, a higher number never starts earlier than a lower one. */
  private orderProblem(): string | undefined {
    if (this.isBreak()) return undefined;
    const v = this.form.getRawValue();
    const n = Number(v.periodNumber);
    if (!v.startTime || !Number.isInteger(n) || n < 1 || n > 30) return undefined;
    const editing = this.period();
    if (editing && editing.statusName !== 'Active') return undefined; // an inactive period is checked when it is activated
    for (const o of this.allSlots()) {
      if (o.slotType !== 'PERIOD' || o.periodNumber === null || o.statusName !== 'Active' || o.periodId === editing?.periodId) continue;
      const oStart = shortTime(o.startTime);
      if (o.periodNumber < n && oStart >= v.startTime) return `Period ${n} must start after period ${o.periodNumber}, which starts at ${oStart}`;
      if (o.periodNumber > n && oStart <= v.startTime) return `Period ${n} must start before period ${o.periodNumber}, which starts at ${oStart}`;
    }
    return undefined;
  }

  protected submit(): void {
    if (this.saving()) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.orderProblem()) return;

    const v = this.form.getRawValue();
    const body: PeriodRequest = this.isBreak()
      ? { slotType: 'BREAK', label: v.label.trim(), startTime: v.startTime, endTime: v.endTime }
      : { periodNumber: Number(v.periodNumber), startTime: v.startTime, endTime: v.endTime };
    const editing = this.period();

    this.saving.set(true);
    (editing ? this.service.updatePeriod(editing.periodId, body) : this.service.createPeriod(body))
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (saved) => {
          this.toast.success(`${this.isBreak() ? 'Break' : 'Period'} ${editing ? 'updated' : 'created'} successfully.`);
          this.saved.emit(saved);
        },
        // Already toasted by the interceptor (a duplicate number, overlapping times); the modal stays open.
        error: () => undefined,
      });
  }
}

function periodNumber(control: AbstractControl): ValidationErrors | null {
  const raw = String(control.value ?? '').trim();
  if (raw === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 30 ? null : { number: true };
}

function endAfterStart(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startTime')?.value as string;
  const end = group.get('endTime')?.value as string;
  return start && end && end <= start ? { order: true } : null; // "HH:mm" strings compare correctly
}
