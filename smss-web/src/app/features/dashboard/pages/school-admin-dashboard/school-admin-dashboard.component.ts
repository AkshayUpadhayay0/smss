import { injectOpen } from '../../../../core/services/feature.service';
import { PlanNoteComponent } from '../../components/plan-note/plan-note.component';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../../../core/services/auth.service';
import { YearContextService } from '../../../../core/services/year-context.service';
import { followViewingYear } from '../../../../core/utils/follow-viewing-year';
import { ButtonComponent, CardComponent, IconComponent } from '../../../../shared/components';
import { ChartHostComponent } from '../../components/chart/chart.component';
import { AdmissionsWidgetComponent } from '../../components/admissions-widget/admissions-widget.component';
import { EventsWidgetComponent } from '../../components/events-widget/events-widget.component';
import { NoticesWidgetComponent } from '../../components/notices-widget/notices-widget.component';
import { AlertsWidgetComponent } from '../../components/alerts-widget/alerts-widget.component';
import { AttendanceTrendWidgetComponent } from '../../components/attendance-trend-widget/attendance-trend-widget.component';
import { FeeTrendWidgetComponent } from '../../components/fee-trend-widget/fee-trend-widget.component';
import { DashCardComponent } from '../../components/dash-card/dash-card.component';
import { WelcomeBannerComponent } from '../../components/welcome-banner/welcome-banner.component';
import { WhatsAppMonthCardComponent } from '../../../whatsapp-usage/components/whatsapp-month-card.component';
import { SchoolAdminDashboard } from '../../models/school-admin-dashboard.model';
import { SchoolAdminDashboardService } from '../../services/school-admin-dashboard.service';
import { glanceCards, incomeExpenseOptions, isEmptyDashboard, kpiCards, moneyCards } from '../../utils/school-admin-dashboard-format';
import { readChartColors } from '../../utils/super-admin-charts';

/**
 * The School Admin's /dashboard: a compact welcome banner, six key figures, the smaller figures, and (only while Finance is open) the school's money.
 * One request (GET /api/Dashboard/school-admin), read-only; the server does all the counting. A module the school has locked has its figures left out.
 */
@Component({
  selector: 'app-school-admin-dashboard',
  imports: [RouterLink, ButtonComponent, CardComponent, IconComponent, ChartHostComponent, DashCardComponent, AttendanceTrendWidgetComponent, FeeTrendWidgetComponent, AlertsWidgetComponent, EventsWidgetComponent, NoticesWidgetComponent, AdmissionsWidgetComponent, WelcomeBannerComponent, PlanNoteComponent, WhatsAppMonthCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './school-admin-dashboard.component.scss',
  templateUrl: './school-admin-dashboard.component.html',
})
export class SchoolAdminDashboardComponent {
  private readonly service = inject(SchoolAdminDashboardService);
  private readonly auth = inject(AuthService);
  private readonly year = inject(YearContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly colors = readChartColors();
  protected readonly open = injectOpen();

  protected readonly data = signal<SchoolAdminDashboard | null>(null);
  /** The viewed year is not the school's current year (or the current one is closed history): say so in words. */
  protected readonly viewingNote = computed(() => {
    const d = this.data();
    const s = d?.session;
    if (!d || !s || s.isCurrent) return null;
    return `You are viewing ${s.name}${s.isClosed ? ' (closed, read-only)' : ''}${d.currentYearName ? `. The school's current year is ${d.currentYearName}` : ''}.`;
  });
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);

  protected readonly kpis = computed(() => (this.data() ? kpiCards(this.data()!, this.open) : []));
  protected readonly glance = computed(() => (this.data() ? glanceCards(this.data()!, this.open) : []));
  /** Money belongs to Finance: with Finance locked the whole section is gone (the fee figures stay in the key row). */
  protected readonly finance = computed(() => {
    const d = this.data();
    return d && this.open('FINANCE') && !d.financeLocked ? moneyCards(d, this.open('FEES')) : [];
  });
  /** The widgets wait for the app's viewing year, not for the dashboard call, so every call starts at once. */
  protected readonly yearKnown = computed(() => this.year.state() !== 'loading');
  /** The viewed year the year-dependent widgets (both trends, alerts) follow; undefined = the server's current year. */
  protected readonly widgetYear = computed(() => (this.year.state() === 'ready' ? (this.year.viewingYearId() ?? undefined) : undefined));
  protected readonly empty = computed(() => (this.data() ? isEmptyDashboard(this.data()!) : false));
  protected readonly incomeExpense = computed(() => incomeExpenseOptions(this.data()!, this.colors));
  protected readonly showChart = computed(() => !!this.data() && this.open('FEES') && this.finance().length > 0);
  /** Only the head count is left: every module is locked. */
  protected readonly bare = computed(() => this.kpis().length <= 1 && this.glance().length === 0 && this.finance().length === 0);

  protected readonly welcomeTitle = computed(() => `Welcome Back, ${this.auth.user()?.roles?.[0] ?? 'School Admin'}!`);
  protected readonly welcomeSub = computed(() => `Here's what's happening at ${this.auth.user()?.schoolName || 'your school'}`);
  protected readonly yearBadge = computed(() => {
    const s = this.data()?.session;
    return s ? `Academic Year ${s.name}` : null;
  });

  protected readonly skeletons = [0, 1, 2, 3, 4, 5];

  constructor() {
    followViewingYear((id) => this.load(id)); // the year comes from the header selector
  }

  protected load(academicYearId?: number): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.service
      .load(academicYearId)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (d) => this.data.set(d),
        error: () => this.loadFailed.set(true),
      });
  }
}
