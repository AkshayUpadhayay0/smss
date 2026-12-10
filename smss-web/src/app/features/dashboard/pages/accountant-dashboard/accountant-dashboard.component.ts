import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { injectOpen } from '../../../../core/services/feature.service';
import { PlanNoteComponent } from '../../components/plan-note/plan-note.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { formatInr } from '../../../../core/utils/currency';
import { followViewingYear } from '../../../../core/utils/follow-viewing-year';
import { ButtonComponent, CardComponent, IconComponent, PageHeaderComponent, TableColumn, TableComponent } from '../../../../shared/components';
import { FinanceTilesComponent } from '../../../finance/components/finance-tiles/finance-tiles.component';
import { publishedLabel } from '../../../notices/utils/notice-format';
import { ChartHostComponent } from '../../components/chart/chart.component';
import { DashboardYearBarComponent } from '../../components/dashboard-year-bar/dashboard-year-bar.component';
import { AccountantDashboard } from '../../models/accountant-dashboard.model';
import { AccountantDashboardService } from '../../services/accountant-dashboard.service';
import { buildAccountantStats } from '../../utils/accountant-dashboard-format';
import { feeCollectionOptions } from '../../utils/role-dashboard-charts';
import { readChartColors } from '../../utils/super-admin-charts';

interface PaymentRow {
  studentId: string;
  receiptNumber: string;
  student: string;
  amount: string;
  paymentMode: string;
  paidOn: string;
}

/**
 * The Accountant's /dashboard: collected today and this month, outstanding, overdue and upcoming dues, the 6-month collection chart and the last 10 payments, with a link to
 * the class-wise report. One request (GET /api/AccountantDashboard/summary), read-only. A part the server could not load says "Unavailable" rather than showing 0.
 */
@Component({
  selector: 'app-accountant-dashboard',
  imports: [RouterLink, ButtonComponent, CardComponent, IconComponent, PageHeaderComponent, TableComponent, ChartHostComponent, DashboardYearBarComponent, FinanceTilesComponent, PlanNoteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../role-dashboard.scss',
  templateUrl: './accountant-dashboard.component.html',
})
export class AccountantDashboardComponent {
  private readonly service = inject(AccountantDashboardService);
  protected readonly open = injectOpen();
  private readonly destroyRef = inject(DestroyRef);
  private readonly colors = readChartColors();

  protected readonly breadcrumbs = [{ label: 'Dashboard' }];
  protected readonly columns: TableColumn<PaymentRow>[] = [
    { key: 'receiptNumber', label: 'Receipt' },
    { key: 'student', label: 'Student' },
    { key: 'amount', label: 'Amount' },
    { key: 'paymentMode', label: 'Mode' },
    { key: 'paidOn', label: 'Paid on' },
  ];

  protected readonly data = signal<AccountantDashboard | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);

  protected readonly cards = computed(() => {
    const d = this.data();
    // every headline card is a fee figure
    return d && this.open('FEES') ? buildAccountantStats(d) : [];
  });
  protected readonly feeChart = computed(() => feeCollectionOptions(this.data()?.collectionTrend ?? [], this.colors));
  protected readonly anyFees = computed(() => (this.data()?.collectionTrend ?? []).some((m) => m.amount > 0));
  protected readonly feesDown = computed(() => this.data()?.partsUnavailable.includes('fees') ?? false);
  protected readonly paymentsDown = computed(() => this.data()?.partsUnavailable.includes('payments') ?? false);
  protected readonly rows = computed<PaymentRow[]>(() =>
    (this.data()?.recentPayments ?? []).map((p) => ({
      studentId: p.studentId,
      receiptNumber: p.receiptNumber,
      student: `${p.studentName} (${p.studentId})`,
      amount: formatInr(p.amount),
      paymentMode: p.paymentMode,
      paidOn: publishedLabel(p.paymentDate),
    })),
  );

  protected readonly subtitle = computed(() => {
    if (!this.open('FEES')) return 'Existing receipts';
    const year = this.data()?.academicYearName;
    return year ? `Fee collection at a glance · dues for academic year ${year}` : 'Fee collection at a glance';
  });

  constructor() {
    followViewingYear((id) => this.load(id)); // the year comes from the header selector
  }

  protected load(academicYearId?: number): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.service
      .summary(academicYearId)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({ next: (d) => this.data.set(d), error: () => this.loadFailed.set(true) });
  }
}
