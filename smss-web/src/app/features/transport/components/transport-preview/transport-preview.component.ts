import { CurrencyPipe, DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TransportChangePreview, ordinalDay } from '../../models/transport.model';

/**
 * What an assign / change area / override / stop would do, in words and in three lists of installments: created, removed, and kept
 * (paid and already-due installments are always shown as kept). Display only: nothing here saves anything.
 */
@Component({
  selector: 'app-transport-preview',
  imports: [CurrencyPipe, DatePipe, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .summary { margin: 0 0 var(--space-4); font-weight: var(--weight-medium); }
    .meta { margin: 0 0 var(--space-4); color: var(--color-text-muted); font-size: var(--text-sm); }
    section { margin-top: var(--space-4); }
    h4 { margin: 0 0 var(--space-2); font-size: var(--text-sm); }
    .scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: var(--text-sm); }
    th, td { padding: var(--space-2) var(--space-3); text-align: left; border-bottom: 1px solid var(--color-border); white-space: nowrap; }
    th.num, td.num { text-align: right; }
    .total { margin: var(--space-2) 0 0; font-size: var(--text-sm); color: var(--color-text-muted); }
    .none { color: var(--color-text-muted); font-size: var(--text-sm); margin: 0; }
    .create h4 { color: var(--color-success, #15803d); }
    .remove h4 { color: var(--color-danger, #b91c1c); }
  `,
  template: `
    @if (preview(); as p) {
      <p class="summary" data-preview="summary">{{ summary() }}</p>
      @if (p.message) {
        <p class="meta">{{ p.message }}</p>
      }
      @if (p.action !== 'NONE') {
        <p class="meta" data-preview="billing">
          Billed {{ p.frequency.toLowerCase() }}, due on the {{ due() }}.
          @if (p.startDate) { Starts {{ p.startDate | date: 'd MMM yyyy' }}. }
        </p>
        @if (p.create.length || p.remove.length) {
          <p class="meta" data-preview="counts">
            {{ p.create.length }} to create, {{ p.remove.length }} to remove, {{ p.keep.length }} kept.
          </p>
        }
        <section class="create" data-preview="create">
          <h4>To be created ({{ p.create.length }})</h4>
          @if (p.create.length) {
            <ng-container [ngTemplateOutlet]="list" [ngTemplateOutletContext]="{ rows: p.create }" />
            <p class="total">Total {{ p.createTotal | currency: 'INR' : 'symbol' : '1.0-2' }}</p>
          } @else { <p class="none">Nothing new is created.</p> }
        </section>
        <section class="remove" data-preview="remove">
          <h4>To be removed ({{ p.remove.length }})</h4>
          @if (p.remove.length) {
            <ng-container [ngTemplateOutlet]="list" [ngTemplateOutletContext]="{ rows: p.remove }" />
            <p class="total">Total {{ p.removeTotal | currency: 'INR' : 'symbol' : '1.0-2' }}</p>
          } @else { <p class="none">Nothing is removed.</p> }
        </section>
        <section data-preview="keep">
          <h4>Kept as they are ({{ p.keep.length }})</h4>
          @if (p.keep.length) {
            <ng-container [ngTemplateOutlet]="list" [ngTemplateOutletContext]="{ rows: p.keep }" />
          } @else { <p class="none">No existing installment.</p> }
        </section>
      }
    }
    <ng-template #list let-rows="rows">
      <div class="scroll" tabindex="0" role="region" aria-label="Installments">
        <table>
          <thead><tr><th scope="col">Due date</th><th scope="col" class="num">Amount</th><th scope="col" class="num">Paid</th><th scope="col">Note</th></tr></thead>
          <tbody>
            @for (d of rows; track $index) {
              <tr>
                <td>{{ d.dueDate | date: 'd MMM yyyy' }}</td>
                <td class="num">{{ d.amountDue | currency: 'INR' : 'symbol' : '1.0-2' }}</td>
                <td class="num">{{ d.amountPaid | currency: 'INR' : 'symbol' : '1.0-2' }}</td>
                <td>{{ d.note }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </ng-template>
  `,
})
export class TransportPreviewComponent {
  readonly preview = input.required<TransportChangePreview>();

  protected readonly due = computed(() => ordinalDay(this.preview().dueDay));

  protected readonly summary = computed(() => {
    const p = this.preview();
    const money = (v: number | null) => (v == null ? '' : `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    switch (p.action) {
      case 'ASSIGN':
      case 'REACTIVATE':
        return `Assign ${p.studentName} to ${p.areaName} at ${money(p.effectiveFee ?? p.feeAmount)} per ${p.frequency.toLowerCase().replace(/ly$/, '')}.`;
      case 'CHANGE_AREA':
        return `Move ${p.studentName} from ${p.previousAreaName} (${money(p.previousFeeAmount)}) to ${p.areaName} (${money(p.feeAmount)}).`;
      case 'OVERRIDE':
        return `Change the amount charged to ${p.studentName} to ${money(p.effectiveFee)}.`;
      case 'STOP':
        return `Stop school transport for ${p.studentName}${p.previousAreaName ? ` (${p.previousAreaName})` : ''} from today.`;
      default:
        return p.message ?? 'Nothing would change.';
    }
  });

}
