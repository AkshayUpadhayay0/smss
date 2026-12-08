import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ROLES } from '../../../../core/config/route-roles';
import { AuthService } from '../../../../core/services/auth.service';
import { YearContextService } from '../../../../core/services/year-context.service';
import { formatInr } from '../../../../core/utils/currency';
import { ButtonComponent, CardComponent, PageHeaderComponent, SelectComponent, SelectOption } from '../../../../shared/components';
import { formatDate } from '../../../admissions/models/admission.model';
import { SalarySlipModalComponent } from '../../components/salary-slip-modal/salary-slip-modal.component';
import { FinanceSummary, ReportView, SalaryRegister, financialYearLabel, financialYearOf, localToday, monthLabel } from '../../models/finance.model';
import { SchoolFinanceService } from '../../services/finance.service';
import { categoryCsv, downloadCsv, monthlyCsv, salaryRegisterCsv } from '../../utils/finance-report-csv';

/**
 * The school's income and expense for one financial year (April to March, the default) or one academic year (the one chosen in the top bar).
 * School Admin and Accountant: totals, months, categories, the salary register and CSV exports. Principal: the totals only (the server sends nothing else).
 */
@Component({
  selector: 'app-finance-reports-page',
  imports: [ReactiveFormsModule, ButtonComponent, CardComponent, PageHeaderComponent, SelectComponent, SalarySlipModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../payroll-page/payroll-page.component.scss',
  templateUrl: './finance-reports-page.component.html',
})
export class FinanceReportsPageComponent {
  private readonly service = inject(SchoolFinanceService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly year = inject(YearContextService);

  protected readonly breadcrumbs = [{ label: 'Finance' }, { label: 'Reports' }];
  protected readonly inr = formatInr;
  /** A figure the server withheld shows as a dash, never as 0. */
  protected readonly money = (v: number | null): string => (v == null ? '—' : formatInr(v));
  protected readonly fmt = formatDate;
  protected readonly month = monthLabel;

  /** Whether this user gets more than totals (the server decides the same way). */
  private readonly seesDetail = computed(() => this.auth.currentUserRoles().some((r) => r === ROLES.SCHOOL_ADMIN || r === ROLES.ACCOUNTANT));
  protected readonly view = signal<ReportView>('financial');
  private readonly thisYear = financialYearOf(localToday());
  protected readonly yearOptions: SelectOption[] = [0, 1, 2, 3, 4, 5].map((back) => ({ label: financialYearLabel(this.thisYear - back), value: String(this.thisYear - back) }));
  protected readonly yearControl = new FormControl(String(this.thisYear), { nonNullable: true });
  private readonly financialYear = toSignal(this.yearControl.valueChanges, { initialValue: this.yearControl.value });

  protected readonly data = signal<FinanceSummary | null>(null);
  protected readonly register = signal<SalaryRegister | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly registerFailed = signal(false);
  /** The register row whose salary slip is open. */
  protected readonly slip = signal<number | null>(null);
  /** The academic view of a school that has no academic year at all. */
  protected readonly noAcademicYear = computed(() => this.view() === 'academic' && this.year.state() === 'none');
  private requests: Subscription[] = [];

  constructor() {
    effect(() => {
      const view = this.view();
      this.financialYear();
      // only the academic view depends on the header's year: a change there must not reload the financial one
      if (view === 'academic') {
        if (this.year.state() === 'loading') return;
        this.year.viewingYearId();
      }
      untracked(() => this.load());
    });
  }

  protected load(): void {
    for (const r of this.requests) r.unsubscribe(); // a slow answer for the previous year must not replace this one
    this.requests = [];
    this.data.set(null);
    this.register.set(null);
    this.failed.set(false);
    this.registerFailed.set(false);
    if (this.noAcademicYear()) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    const view = this.view();
    const fy = Number(this.yearControl.value);
    const academicYearId = view === 'academic' ? (this.year.viewingYearId() ?? undefined) : undefined;
    this.requests.push(
      this.service
        .reportSummary(view, fy, academicYearId)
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
        }),
    );
    if (this.seesDetail())
      this.requests.push(
        this.service
          .salaryRegister(view, fy, academicYearId)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({ next: (r) => this.register.set(r), error: () => this.registerFailed.set(true) }),
      );
  }

  protected voidedMonths(d: FinanceSummary): string {
    return d.voidedLaterMonths.map(monthLabel).join(', ');
  }

  protected exportMonthly(d: FinanceSummary): void {
    downloadCsv(monthlyCsv(d), `finance-monthly-${d.label}`);
  }

  protected exportCategories(d: FinanceSummary): void {
    downloadCsv(categoryCsv(d.categories ?? []), `finance-categories-${d.label}`);
  }

  protected exportRegister(r: SalaryRegister): void {
    downloadCsv(salaryRegisterCsv(r), `salary-register-by-paid-date-${r.label}`);
  }
}
