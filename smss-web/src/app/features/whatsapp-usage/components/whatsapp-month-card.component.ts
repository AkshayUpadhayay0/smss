import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, switchMap } from 'rxjs';
import { DashPanelComponent } from '../../dashboard/components/dash-panel/dash-panel.component';
import { WidgetState, loadWidget } from '../../dashboard/utils/widget-state';
import { WhatsAppUsage } from '../models/whatsapp-usage.model';
import { WhatsAppUsageService } from '../services/whatsapp-usage.service';

/** The School Admin dashboard's small card: WhatsApp messages sent and failed this month. Loads and fails on its own. */
@Component({
  selector: 'app-whatsapp-month-card',
  imports: [DashPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; --dash-panel-body: 88px; }
    dl { display: flex; flex-wrap: wrap; gap: var(--space-6); margin: 0; }
    dt { font-size: var(--text-sm); color: var(--color-text-muted); }
    dd { margin: 0; font-size: var(--text-xl, 1.5rem); font-weight: var(--weight-bold); color: var(--color-text); }
    p { margin: var(--space-3) 0 0; font-size: var(--text-sm); color: var(--color-text); }
  `,
  template: `
    <app-dash-panel title="WhatsApp messages this month" [state]="panelState()" [emptyText]="emptyText()" (retry)="reload.next()">
      @if (usage(); as u) {
        <dl>
          <div><dt>Sent</dt><dd data-count="sent">{{ u.thisMonth.sent.toLocaleString('en-IN') }}</dd></div>
          <div><dt>Failed</dt><dd data-count="failed">{{ u.thisMonth.failed.toLocaleString('en-IN') }}</dd></div>
        </dl>
        @if (!u.sendingEnabled) { <p data-note="off">WhatsApp sending is off.</p> }
      }
    </app-dash-panel>
  `,
})
export class WhatsAppMonthCardComponent {
  private readonly service = inject(WhatsAppUsageService);
  protected readonly reload = new BehaviorSubject<void>(undefined);

  private readonly state = toSignal(
    this.reload.pipe(switchMap(() => loadWidget(this.service.mine(), (u) => (u.thisMonth.sent + u.thisMonth.failed > 0 ? null : `${u.sendingEnabled ? '' : 'WhatsApp sending is off. '}No WhatsApp messages this month.`)))),
    { initialValue: { kind: 'loading' } as WidgetState<WhatsAppUsage> },
  );
  protected readonly panelState = computed(() => { const k = this.state().kind; return k === 'locked' ? 'error' : k; });
  protected readonly emptyText = computed(() => { const s = this.state(); return s.kind === 'empty' ? s.message : ''; });
  protected readonly usage = computed(() => { const s = this.state(); return s.kind === 'ready' ? s.data : null; });
}
