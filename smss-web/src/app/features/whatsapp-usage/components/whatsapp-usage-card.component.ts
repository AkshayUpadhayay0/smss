import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, combineLatest, switchMap } from 'rxjs';
import { DashPanelComponent } from '../../dashboard/components/dash-panel/dash-panel.component';
import { WidgetState, loadWidget } from '../../dashboard/utils/widget-state';
import { WhatsAppUsage, purposeLabel } from '../models/whatsapp-usage.model';
import { WhatsAppUsageService } from '../services/whatsapp-usage.service';

/** The Super Admin's view of one school's WhatsApp usage: this month, last month and all time, by purpose. Loads and fails on its own. */
@Component({
  selector: 'app-whatsapp-usage-card',
  imports: [DashPanelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; margin-top: var(--space-4); --dash-panel-body: 160px; }
    .scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); color: var(--color-text); }
    th, td { padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--color-border); text-align: right; white-space: nowrap; }
    th:first-child { text-align: left; }
    h4 { margin: var(--space-4) 0 var(--space-2); font-size: var(--text-sm); font-weight: var(--weight-semibold); }
    p { margin: var(--space-3) 0 0; font-size: var(--text-sm); color: var(--color-text-muted); }
  `,
  template: `
    <app-dash-panel title="WhatsApp usage" [state]="panelState()" [emptyText]="emptyText()" (retry)="reload.next()">
      @if (usage(); as u) {
        @if (!u.sendingEnabled) { <p data-note="off">WhatsApp sending is off.</p> }
        <div class="scroll">
          <table data-table="periods">
            <thead><tr><th scope="col">Period</th><th scope="col">Sent</th><th scope="col">Delivered</th><th scope="col">Read</th><th scope="col">Failed</th></tr></thead>
            <tbody>
              @for (p of periods(); track p.key) {
                <tr [attr.data-period]="p.key"><th scope="row">{{ p.label }}</th><td>{{ p.counts.sent }}</td><td>{{ p.counts.delivered }}</td><td>{{ p.counts.read }}</td><td>{{ p.counts.failed }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <h4>By purpose</h4>
        <div class="scroll">
          <table data-table="purposes">
            <thead>
              <tr><th scope="col">Purpose</th>@for (p of periods(); track p.key) { <th scope="col">{{ p.label }}: sent / failed</th> }</tr>
            </thead>
            <tbody>
              @for (row of purposes(); track row.code) {
                <tr [attr.data-purpose]="row.code"><th scope="row">{{ row.label }}</th>@for (c of row.cells; track $index) { <td>{{ c }}</td> }</tr>
              }
            </tbody>
          </table>
        </div>
        <p>Delivered and read are known only where WhatsApp reports them back.</p>
      }
    </app-dash-panel>
  `,
})
export class WhatsAppUsageCardComponent {
  private readonly service = inject(WhatsAppUsageService);
  readonly schoolId = input.required<string>();
  protected readonly reload = new BehaviorSubject<void>(undefined);

  private readonly state = toSignal(
    combineLatest([toObservable(this.schoolId), this.reload]).pipe(
      switchMap(([id]) => loadWidget(this.service.forSchool(id), (u) => (u.allTime.sent + u.allTime.failed > 0 ? null : `${u.sendingEnabled ? '' : 'WhatsApp sending is off. '}This school has no WhatsApp messages yet.`))),
    ),
    { initialValue: { kind: 'loading' } as WidgetState<WhatsAppUsage> },
  );
  protected readonly panelState = computed(() => { const k = this.state().kind; return k === 'locked' ? 'error' : k; });
  protected readonly emptyText = computed(() => { const s = this.state(); return s.kind === 'empty' ? s.message : ''; });
  protected readonly usage = computed(() => { const s = this.state(); return s.kind === 'ready' ? s.data : null; });

  protected readonly periods = computed(() => {
    const u = this.usage();
    return u ? [
      { key: 'thisMonth', label: 'This month', counts: u.thisMonth },
      { key: 'lastMonth', label: 'Last month', counts: u.lastMonth },
      { key: 'allTime', label: 'All time', counts: u.allTime },
    ] : [];
  });
  /** Every purpose seen at all (all time contains the months), in the all-time order. */
  protected readonly purposes = computed(() => (this.usage()?.allTime.byPurpose ?? []).map((p) => ({
    code: p.purpose,
    label: purposeLabel(p.purpose),
    cells: this.periods().map(({ counts }) => { const x = counts.byPurpose.find((y) => y.purpose === p.purpose); return `${x?.sent ?? 0} / ${x?.failed ?? 0}`; }),
  })));
}
