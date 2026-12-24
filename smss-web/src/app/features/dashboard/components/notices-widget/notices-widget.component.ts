import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, switchMap } from 'rxjs';
import { Notice } from '../../../notices/models/notice.model';
import { SchoolAdminDashboardService } from '../../services/school-admin-dashboard.service';
import { noticeRows } from '../../utils/school-admin-lists-format';
import { WidgetState, loadWidget } from '../../utils/widget-state';
import { DashPanelComponent } from '../dash-panel/dash-panel.component';

/** Recent Notices: the newest five of the school (GET api/Notice?take=5; a School Admin sees every audience). Title, audience and date only. Loads and fails on its own. */
@Component({
  selector: 'app-notices-widget',
  imports: [DashPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../dash-list.scss',
  template: `
    @if (state().kind !== 'locked') {
      <app-dash-panel title="Recent Notices" [state]="panelState()" [emptyText]="emptyText()" viewAll="/notices" (retry)="reload.next()">
        <ul class="items">
          @for (n of rows(); track n.id) {
            <li class="item" [attr.data-notice]="n.id">
              <span class="text"><span class="title">{{ n.title }}</span><span class="sub">{{ n.published }}</span></span>
              <span class="tag">{{ n.audience }}</span>
            </li>
          }
        </ul>
      </app-dash-panel>
    }
  `,
})
export class NoticesWidgetComponent {
  private readonly service = inject(SchoolAdminDashboardService);
  protected readonly reload = new BehaviorSubject<void>(undefined);
  protected readonly state = toSignal(this.reload.pipe(switchMap(() => loadWidget(this.service.recentNotices(5), (l) => (l.length ? null : 'No notices yet.')))), { initialValue: { kind: 'loading' } as WidgetState<Notice[]> });
  protected readonly panelState = computed(() => { const k = this.state().kind; return k === 'locked' ? 'error' : k; });
  protected readonly emptyText = computed(() => { const s = this.state(); return s.kind === 'empty' ? s.message : ''; });
  protected readonly rows = computed(() => { const s = this.state(); return s.kind === 'ready' ? noticeRows(s.data) : []; });
}
