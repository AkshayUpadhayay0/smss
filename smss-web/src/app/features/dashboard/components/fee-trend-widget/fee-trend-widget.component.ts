import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, catchError, combineLatest, map, startWith, switchMap } from 'rxjs';
import { FeeTrend } from '../../models/school-admin-trend.model';
import { SchoolAdminDashboardService } from '../../services/school-admin-dashboard.service';
import { WidgetState, isFeatureLocked } from '../../utils/widget-state';
import { feeBarOptions, feeSummary, trendEmptyText } from '../../utils/school-admin-trend-charts';
import { readChartColors } from '../../utils/super-admin-charts';
import { ChartHostComponent } from '../chart/chart.component';
import { DashPanelComponent } from '../dash-panel/dash-panel.component';

/** Fees received per month of the viewed year (last 6). The strong bar is the month the Fee Collected card shows. Loads and fails on its own. */
@Component({
  selector: 'app-fee-trend-widget',
  imports: [DashPanelComponent, ChartHostComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `:host { display: block; min-width: 0; height: 100%; } .sub { margin: 0 0 var(--space-1); font-size: var(--text-sm); color: var(--color-text-muted); }`,
  template: `
    @if (state().kind !== 'locked') {
      <app-dash-panel title="Fees received, last 6 months" [state]="panelState()" [emptyText]="emptyText()" (retry)="reload.next()">
        @if (options(); as o) {
          <p class="sub">This academic year only. The darker bar is the month on the Fee Collected card.</p>
          <app-chart [options]="o" [label]="summary()" />
        }
      </app-dash-panel>
    }
  `,
})
export class FeeTrendWidgetComponent {
  private readonly service = inject(SchoolAdminDashboardService);
  private readonly colors = readChartColors();
  readonly yearId = input<number | undefined>();
  protected readonly reload = new BehaviorSubject<void>(undefined);

  protected readonly state = toSignal(
    combineLatest([toObservable(this.yearId), this.reload]).pipe(
      switchMap(([id]) =>
        this.service.feeTrend(id).pipe(
          map((t): WidgetState<FeeTrend> =>
            t.emptyReason || t.months.length === 0
              ? { kind: 'empty', message: trendEmptyText(t.emptyReason ?? 'NO_YEAR', t.session?.name) }
              : { kind: 'ready', data: t }),
          catchError((e): [WidgetState<FeeTrend>] => [isFeatureLocked(e) ? { kind: 'locked' } : { kind: 'error' }]),
          startWith<WidgetState<FeeTrend>>({ kind: 'loading' }),
        ),
      ),
    ),
    { initialValue: { kind: 'loading' } as WidgetState<FeeTrend> },
  );
  protected readonly panelState = computed(() => {
    const k = this.state().kind;
    return k === 'locked' ? 'error' : k;
  });
  protected readonly emptyText = computed(() => { const s = this.state(); return s.kind === 'empty' ? s.message : ''; });
  protected readonly options = computed(() => { const s = this.state(); return s.kind === 'ready' ? feeBarOptions(s.data, this.colors) : null; });
  protected readonly summary = computed(() => { const s = this.state(); return s.kind === 'ready' ? feeSummary(s.data) : ''; });
}
