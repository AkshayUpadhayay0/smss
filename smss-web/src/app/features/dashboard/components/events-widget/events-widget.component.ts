import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, switchMap } from 'rxjs';
import { SchoolEvent } from '../../../calendar/models/calendar.model';
import { SchoolAdminDashboardService } from '../../services/school-admin-dashboard.service';
import { eventRows } from '../../utils/school-admin-lists-format';
import { WidgetState, loadWidget } from '../../utils/widget-state';
import { DashPanelComponent } from '../dash-panel/dash-panel.component';

/** Upcoming Events: the next five from the school calendar (GET api/SchoolEvent/upcoming), ones still running included. Loads and fails on its own. */
@Component({
  selector: 'app-events-widget',
  imports: [DashPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../dash-list.scss',
  template: `
    @if (state().kind !== 'locked') {
      <app-dash-panel title="Upcoming Events" [state]="panelState()" [emptyText]="emptyText()" viewAll="/calendar" (retry)="reload.next()">
        <ul class="items">
          @for (e of rows(); track e.id) {
            <li class="item" [attr.data-event]="e.id">
              <span class="dot" [style.background]="e.color" aria-hidden="true"></span>
              <span class="text"><span class="title">{{ e.title }}</span><span class="sub">{{ e.when }}</span></span>
              @if (e.ongoing) { <span class="tag">Ongoing</span> }
            </li>
          }
        </ul>
      </app-dash-panel>
    }
  `,
})
export class EventsWidgetComponent {
  private readonly service = inject(SchoolAdminDashboardService);
  protected readonly reload = new BehaviorSubject<void>(undefined);
  protected readonly state = toSignal(this.reload.pipe(switchMap(() => loadWidget(this.service.upcomingEvents(5), (l) => (l.length ? null : 'No upcoming events.')))), { initialValue: { kind: 'loading' } as WidgetState<SchoolEvent[]> });
  protected readonly panelState = computed(() => { const k = this.state().kind; return k === 'locked' ? 'error' : k; });
  protected readonly emptyText = computed(() => { const s = this.state(); return s.kind === 'empty' ? s.message : ''; });
  protected readonly rows = computed(() => { const s = this.state(); return s.kind === 'ready' ? eventRows(s.data) : []; });
}
