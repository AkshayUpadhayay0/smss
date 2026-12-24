import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, switchMap } from 'rxjs';
import { RecentAdmission } from '../../models/school-admin-lists.model';
import { SchoolAdminDashboardService } from '../../services/school-admin-dashboard.service';
import { admissionRows } from '../../utils/school-admin-lists-format';
import { WidgetState, loadWidget } from '../../utils/widget-state';
import { DashPanelComponent } from '../dash-panel/dash-panel.component';

/** Recent Admissions: the newest five applications with their real status. Name, application number, class and date only. Loads and fails on its own. */
@Component({
  selector: 'app-admissions-widget',
  imports: [DashPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../dash-list.scss',
  template: `
    @if (state().kind !== 'locked') {
      <app-dash-panel title="Recent Admissions" [state]="panelState()" [emptyText]="emptyText()" viewAll="/admissions" (retry)="reload.next()">
        <ul class="items">
          @for (a of rows(); track a.id) {
            <li class="item" [attr.data-admission]="a.id">
              <span class="text"><span class="title">{{ a.name }}</span><span class="sub">{{ a.number }} · {{ a.className }} · {{ a.date }}</span></span>
              <span class="chip" [class]="a.tone" data-status>{{ a.statusLabel }}</span>
            </li>
          }
        </ul>
      </app-dash-panel>
    }
  `,
})
export class AdmissionsWidgetComponent {
  private readonly service = inject(SchoolAdminDashboardService);
  protected readonly reload = new BehaviorSubject<void>(undefined);
  protected readonly state = toSignal(this.reload.pipe(switchMap(() => loadWidget(this.service.recentAdmissions(5), (l) => (l.length ? null : 'No admission applications yet.')))), { initialValue: { kind: 'loading' } as WidgetState<RecentAdmission[]> });
  protected readonly panelState = computed(() => { const k = this.state().kind; return k === 'locked' ? 'error' : k; });
  protected readonly emptyText = computed(() => { const s = this.state(); return s.kind === 'empty' ? s.message : ''; });
  protected readonly rows = computed(() => { const s = this.state(); return s.kind === 'ready' ? admissionRows(s.data) : []; });
}
