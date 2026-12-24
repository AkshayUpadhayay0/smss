import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, catchError, combineLatest, map, of, startWith, switchMap } from 'rxjs';
import { AttendanceTrend } from '../../models/school-admin-trend.model';
import { SchoolAdminDashboardService } from '../../services/school-admin-dashboard.service';
import { WidgetState, isFeatureLocked } from '../../utils/widget-state';
import { attendanceAreaOptions, attendanceSummary, trendEmptyText } from '../../utils/school-admin-trend-charts';
import { percent } from '../../utils/school-admin-dashboard-format';
import { readChartColors } from '../../utils/super-admin-charts';
import { ChartHostComponent } from '../chart/chart.component';
import { DashPanelComponent } from '../dash-panel/dash-panel.component';

/** Attendance of the last 14 school days (present / marked, school-wide, the Attendance card's own rule). Loads and fails on its own. */
@Component({
  selector: 'app-attendance-trend-widget',
  imports: [DashPanelComponent, ChartHostComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `:host { display: block; min-width: 0; height: 100%; } .badge { font-size: var(--text-sm); font-weight: var(--weight-semibold); padding: 3px 10px; border-radius: var(--radius-pill); color: var(--color-text); background: var(--color-success-soft); border: 1px solid color-mix(in srgb, var(--color-success) 55%, transparent); } .sub { margin: 0 0 var(--space-1); font-size: var(--text-sm); color: var(--color-text-muted); }`,
  template: `
    @if (state().kind !== 'locked') {
      <app-dash-panel title="Attendance, last 14 school days" [state]="panelState()" [emptyText]="emptyText()" (retry)="reload.next()">
        @if (trend(); as t) {
          @if (t.averagePercent !== null) {
            <span panelBadge class="badge" data-badge="average">Avg {{ avg() }} · {{ t.daysMarked }} {{ t.daysMarked === 1 ? 'day' : 'days' }} marked</span>
          }
          <p class="sub">Present out of marked, whole school. Days nobody marked are left as gaps.</p>
          <app-chart [options]="options()!" [label]="summary()" />
        }
      </app-dash-panel>
    }
  `,
})
export class AttendanceTrendWidgetComponent {
  private readonly service = inject(SchoolAdminDashboardService);
  private readonly colors = readChartColors();
  /** The viewed academic year (the dashboard's own). */
  readonly yearId = input<number | undefined>();
  protected readonly reload = new BehaviorSubject<void>(undefined);

  protected readonly state = toSignal(
    combineLatest([toObservable(this.yearId), this.reload]).pipe(
      switchMap(([id]) =>
        this.service.attendanceTrend(id).pipe(
          map((t): WidgetState<AttendanceTrend> =>
            t.emptyReason || t.days.length === 0
              ? { kind: 'empty', message: trendEmptyText(t.emptyReason ?? 'NO_SCHOOL_DAYS') }
              : { kind: 'ready', data: t }),
          catchError((e): [WidgetState<AttendanceTrend>] => [isFeatureLocked(e) ? { kind: 'locked' } : { kind: 'error' }]),
          startWith<WidgetState<AttendanceTrend>>({ kind: 'loading' }),
        ),
      ),
    ),
    { initialValue: { kind: 'loading' } as WidgetState<AttendanceTrend> },
  );
  protected readonly panelState = computed(() => {
    const k = this.state().kind;
    return k === 'locked' ? 'error' : k;
  });
  protected readonly emptyText = computed(() => { const s = this.state(); return s.kind === 'empty' ? s.message : ''; });
  protected readonly trend = computed(() => { const s = this.state(); return s.kind === 'ready' ? s.data : null; });
  protected readonly options = computed(() => { const t = this.trend(); return t ? attendanceAreaOptions(t, this.colors) : null; });
  protected readonly summary = computed(() => { const t = this.trend(); return t ? attendanceSummary(t) : ''; });
  protected readonly avg = computed(() => { const t = this.trend(); return t?.averagePercent == null ? '' : percent(t.averagePercent, 100); });
}
