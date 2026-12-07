import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ToastService } from '../../../../core/services/toast.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, CardComponent } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { VoidReasonModalComponent } from '../../../company-finance/components/void-reason-modal/void-reason-modal.component';
import { EmployeeSalary, SalaryRevision } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';
import { SalaryRevisionModalComponent } from '../salary-revision-modal/salary-revision-modal.component';

/** One employee's salary and its history, on the employee page (a School Admin page). */
@Component({
  selector: 'app-salary-card',
  imports: [ButtonComponent, CardComponent, SalaryRevisionModalComponent, VoidReasonModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-3); }
    .head p { margin: 0; }
    .muted { color: var(--color-text-muted); font-size: var(--text-sm); }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: flex; justify-content: space-between; align-items: center; gap: var(--space-3); padding: var(--space-3) 0; border-top: 1px solid var(--color-border); }
    li.voided strong { text-decoration: line-through; color: var(--color-text-muted); }
  `,
  template: `
    <app-card title="Salary">
      @if (failed()) {
        <p class="muted">The salary could not be loaded. <app-button variant="secondary" size="sm" (click)="load()">Retry</app-button></p>
      } @else if (salary(); as s) {
        <div class="head">
          <div>
            @if (s.current; as c) {
              <p><strong>{{ inr(c.monthlyAmount) }}</strong> a month, since {{ fmt(c.effectiveFrom) }}</p>
            } @else {
              <p><strong>Salary not set</strong></p>
            }
            @if (s.upcoming; as u) {
              <p class="muted">{{ inr(u.monthlyAmount) }} from {{ fmt(u.effectiveFrom) }}</p>
            }
          </div>
          <app-button size="sm" (click)="adding.set(true)">{{ s.history.length ? 'Revise salary' : 'Set salary' }}</app-button>
        </div>
        <ul>
          @for (r of s.history; track r.salaryId) {
            <li [class.voided]="r.status === 'Voided'">
              <div>
                <strong>{{ inr(r.monthlyAmount) }}</strong> from {{ fmt(r.effectiveFrom) }}
                <div class="muted">Recorded by {{ r.recordedByName || '—' }}{{ r.note ? ' · ' + r.note : '' }}</div>
                @if (r.status === 'Voided') {
                  <div class="muted">Voided by {{ r.voidedByName || '—' }}: {{ r.voidReason }}</div>
                }
              </div>
              @if (r.status === 'Active') {
                <app-button variant="danger-ghost" size="sm" (click)="voiding.set(r)">Void</app-button>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="muted">Loading salary…</p>
      }
    </app-card>

    @if (adding() && salary(); as s) {
      <app-salary-revision-modal [employeeId]="employeeId()" [employeeName]="s.employeeName" (saved)="onSaved($event)" (closed)="adding.set(false)" />
    }
    @if (voiding(); as r) {
      <app-void-reason-modal
        title="Void salary"
        [prompt]="'Void the ' + inr(r.monthlyAmount) + ' salary from ' + fmt(r.effectiveFrom) + '? Salaries already paid keep their amounts.'"
        [busy]="voidBusy()"
        (confirmed)="confirmVoid($event)"
        (closed)="voiding.set(null)"
      />
    }
  `,
})
export class SalaryCardComponent implements OnInit {
  private readonly service = inject(SchoolFinanceService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly employeeId = input.required<string>();

  protected readonly inr = formatInr;
  protected readonly fmt = formatDate;
  protected readonly salary = signal<EmployeeSalary | null>(null);
  protected readonly failed = signal(false);
  protected readonly adding = signal(false);
  protected readonly voiding = signal<SalaryRevision | null>(null);
  protected readonly voidBusy = signal(false);

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.failed.set(false);
    this.service
      .salary(this.employeeId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (s) => this.salary.set(s), error: () => this.failed.set(true) });
  }

  protected onSaved(salary: EmployeeSalary): void {
    this.salary.set(salary);
    this.adding.set(false);
  }

  protected confirmVoid(reason: string): void {
    const revision = this.voiding();
    if (!revision) return;
    this.voidBusy.set(true);
    this.service
      .voidSalary(revision.salaryId, reason)
      .pipe(finalize(() => this.voidBusy.set(false)), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (s) => {
          this.salary.set(s);
          this.voiding.set(null);
          this.toast.success('Salary voided.');
        },
        error: () => undefined,
      });
  }
}
