import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { BehaviorSubject, catchError, combineLatest, map, startWith, switchMap } from 'rxjs';
import { IconComponent } from '../../../../shared/components';
import { IconName } from '../../../../shared/components/icon/icons';
import { SchoolAdminAlerts } from '../../models/school-admin-alerts.model';
import { SchoolAdminDashboardService } from '../../services/school-admin-dashboard.service';
import { alertRows } from '../../utils/school-admin-alerts-format';
import { WidgetState, isFeatureLocked } from '../../utils/widget-state';
import { DashPanelComponent } from '../dash-panel/dash-panel.component';

/**
 * Alerts & Reminders: one row per thing the server checked. Amber = something waits, green tick = checked and clear, grey = could not be checked.
 * The server leaves out whatever the school has locked; this widget loads and fails on its own.
 */
@Component({
  selector: 'app-alerts-widget',
  imports: [DashPanelComponent, IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './alerts-widget.component.scss',
  template: `
    @if (state().kind !== 'locked') {
      <app-dash-panel title="Alerts & Reminders" [state]="panelState()" [emptyText]="emptyText()" (retry)="reload.next()">
        @if (attention() > 0) {
          <span panelBadge class="badge warn" data-badge="attention">{{ attention() }} need{{ attention() === 1 ? 's' : '' }} attention</span>
        } @else if (rows().length) {
          <span panelBadge class="badge good" data-badge="clear">All clear</span>
        }
        <ul class="rows">
          @for (r of rows(); track r.code) {
            <li class="row" [class]="r.tone" [attr.data-alert]="r.code" [attr.data-tone]="r.tone">
              @if (r.link) {
                <a class="body" [routerLink]="r.link">
                  <span class="mark" aria-hidden="true"><app-icon [name]="icon(r.tone)" [size]="18" /></span>
                  <span class="text">{{ r.text }}</span>
                  <app-icon class="go" name="chevron-right" [size]="16" />
                </a>
              } @else {
                <span class="body">
                  <span class="mark" aria-hidden="true"><app-icon [name]="icon(r.tone)" [size]="18" /></span>
                  <span class="text">{{ r.text }}</span>
                </span>
              }
            </li>
          }
        </ul>
      </app-dash-panel>
    }
  `,
})
export class AlertsWidgetComponent {
  private readonly service = inject(SchoolAdminDashboardService);
  /** The viewed academic year (the dashboard's own). */
  readonly yearId = input<number | undefined>();
  protected readonly reload = new BehaviorSubject<void>(undefined);

  protected readonly state = toSignal(
    combineLatest([toObservable(this.yearId), this.reload]).pipe(
      switchMap(([id]) =>
        this.service.alerts(id).pipe(
          map((a): WidgetState<SchoolAdminAlerts> => (a.items.length === 0 ? { kind: 'empty', message: 'All clear. Nothing needs checking right now.' } : { kind: 'ready', data: a })),
          catchError((e): [WidgetState<SchoolAdminAlerts>] => [isFeatureLocked(e) ? { kind: 'locked' } : { kind: 'error' }]),
          startWith<WidgetState<SchoolAdminAlerts>>({ kind: 'loading' }),
        ),
      ),
    ),
    { initialValue: { kind: 'loading' } as WidgetState<SchoolAdminAlerts> },
  );
  protected readonly panelState = computed(() => {
    const k = this.state().kind;
    return k === 'locked' ? 'error' : k;
  });
  protected readonly emptyText = computed(() => { const s = this.state(); return s.kind === 'empty' ? s.message : ''; });
  protected readonly rows = computed(() => { const s = this.state(); return s.kind === 'ready' ? alertRows(s.data.items) : []; });
  protected icon(tone: string): IconName { return tone === 'ok' ? 'circle-check' : tone === 'attention' ? 'triangle-alert' : 'circle-alert'; }
  protected readonly attention = computed(() => this.rows().filter((r) => r.tone === 'attention').length);
}
