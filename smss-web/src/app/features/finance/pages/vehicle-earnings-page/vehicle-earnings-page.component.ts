import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { YearContextService } from '../../../../core/services/year-context.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, CardComponent, PageHeaderComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { VehicleEarningDetails, VehicleEarningRow, VehicleEarnings, VehiclePeriod, localToday, monthLabel } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';
import { downloadCsv, vehicleEarningsCsv } from '../../utils/finance-report-csv';

/** The last 24 months, newest first, as `yyyy-MM-01`. */
function recentMonths(today: string): SelectOption[] {
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: 24 }, (_, back) => {
    const value = new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10);
    return { value, label: monthLabel(value) };
  });
}

/** What each bus earns and costs, for one month or one academic year. School Admin and Accountant (it shows driver salaries). */
@Component({
  selector: 'app-vehicle-earnings-page',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, PageHeaderComponent, SelectComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../payroll-page/payroll-page.component.scss',
  templateUrl: './vehicle-earnings-page.component.html',
})
export class VehicleEarningsPageComponent {
  private readonly service = inject(SchoolFinanceService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly year = inject(YearContextService);

  protected readonly breadcrumbs = [{ label: 'Finance' }, { label: 'Vehicle Earnings' }];
  protected readonly inr = formatInr;
  protected readonly fmt = formatDate;
  protected readonly monthName = monthLabel;

  protected readonly view = signal<'month' | 'academic'>('month');
  protected readonly monthOptions = recentMonths(localToday());
  protected readonly monthControl = new FormControl(this.monthOptions[0].value as string, { nonNullable: true });
  private readonly month = toSignal(this.monthControl.valueChanges, { initialValue: this.monthControl.value });

  protected readonly data = signal<VehicleEarnings | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly noAcademicYear = computed(() => this.view() === 'academic' && this.year.state() === 'none');
  /** The line whose students, expenses and drivers are open below the table. */
  protected readonly selected = signal<VehicleEarningRow | null>(null);
  protected readonly details = signal<VehicleEarningDetails | null>(null);
  protected readonly detailsFailed = signal(false);
  private request?: Subscription;
  private detailsRequest?: Subscription;

  constructor() {
    effect(() => {
      const view = this.view();
      this.month();
      if (view === 'academic') {
        if (this.year.state() === 'loading') return;
        this.year.viewingYearId();
      }
      untracked(() => this.load());
    });
  }

  protected load(): void {
    this.request?.unsubscribe(); // a slow answer for the previous period must not replace this one
    this.close();
    this.data.set(null);
    this.failed.set(false);
    if (this.noAcademicYear()) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.request = this.service
      .vehicleEarnings(this.period())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (d) => {
          this.data.set(d);
          this.loading.set(false);
        },
        error: () => {
          this.failed.set(true);
          this.loading.set(false);
        },
      });
  }

  protected open(row: VehicleEarningRow): void {
    this.close();
    this.selected.set(row);
    this.detailsRequest = this.service
      .vehicleEarningDetails(this.period(), row.vehicleId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: (d) => this.details.set(d), error: () => this.detailsFailed.set(true) });
  }

  protected close(): void {
    this.detailsRequest?.unsubscribe();
    this.selected.set(null);
    this.details.set(null);
    this.detailsFailed.set(false);
  }

  protected exportCsv(d: VehicleEarnings): void {
    downloadCsv(vehicleEarningsCsv(d), `vehicle-earnings-${d.label}`);
  }

  private period(): VehiclePeriod {
    if (this.view() === 'academic') return { view: 'academic', academicYearId: this.year.viewingYearId() ?? undefined };
    const [year, month] = this.monthControl.value.split('-').map(Number);
    return { view: 'month', month, year };
  }
}
