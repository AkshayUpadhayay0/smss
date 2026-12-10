import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../../../../shared/components';

/** What a dashboard shows when every module it reports on is locked, so it reads as finished rather than broken. A student is told nothing about plans. */
@Component({
  selector: 'app-plan-note',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .note { display: flex; flex-direction: column; align-items: center; gap: var(--space-2); padding: var(--space-6) var(--space-4); text-align: center;
      border: 1px solid var(--color-border); border-radius: var(--radius-lg, 12px); background: var(--color-surface, #fff); }
    app-icon { color: var(--color-primary-700, var(--color-primary)); }
    h2 { margin: 0; font-size: var(--text-base); }
    p { margin: 0; max-width: 34rem; color: var(--color-text-muted); font-size: var(--text-sm); }
  `,
  template: `
    <div class="note" role="status" data-plan-note>
      <app-icon name="layout-dashboard" [size]="28" />
      @if (audience() === 'student') {
        <h2>That is everything for now</h2>
        <p>There is nothing else to show here at the moment.</p>
      } @else {
        <h2>Your dashboard is ready</h2>
        <p>The other modules are not part of your school's current plan. Their figures will appear here when they are.</p>
      }
    </div>
  `,
})
export class PlanNoteComponent {
  readonly audience = input<'staff' | 'student'>('staff');
}
