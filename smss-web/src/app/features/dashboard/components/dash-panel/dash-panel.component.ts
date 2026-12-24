import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonComponent, IconComponent } from '../../../../shared/components';

/** The frame of one dashboard widget: title, optional badge, and ONE of skeleton / error (with Try again) / empty / content. Locked widgets are simply not rendered by their parent. */
@Component({
  selector: 'app-dash-panel',
  imports: [ButtonComponent, IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; min-width: 0; height: 100%; }
    .panel { box-sizing: border-box; height: 100%; background: var(--color-surface); border: 1px solid var(--color-border); border-radius: var(--radius-lg); padding: var(--space-4) var(--space-5); box-shadow: var(--shadow-xs); }
    header { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-2); min-height: 40px; }
    h3 { margin: 0; flex: 1; min-width: 0; font-size: var(--text-md); font-weight: var(--weight-semibold); color: var(--color-text); }
    .all { display: inline-flex; align-items: center; min-height: 40px; padding: 0 var(--space-2); border-radius: var(--radius-sm); font-size: var(--text-sm); font-weight: var(--weight-semibold); color: var(--color-primary-700); text-decoration: none; white-space: nowrap; }
    .all:hover { text-decoration: underline; }
    .all:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
    .msg { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-3); min-height: var(--dash-panel-body, 240px); padding: var(--space-6) var(--space-2); text-align: center; color: var(--color-text); }
    .msg p { margin: 0; }
    .sk { min-height: var(--dash-panel-body, 240px); border-radius: var(--radius-md); background: linear-gradient(90deg, var(--color-surface-muted) 25%, var(--color-border) 37%, var(--color-surface-muted) 63%); background-size: 400% 100%; animation: shimmer 1.4s ease infinite; }
    @keyframes shimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }
    @media (prefers-reduced-motion: reduce) { .sk { animation: none; } }
  `,
  template: `
    <section class="panel" [attr.aria-label]="title()" [attr.data-state]="state()">
      <header>
        <h3>{{ title() }}</h3>
        <ng-content select="[panelBadge]" />
        @if (viewAll() && (state() === 'ready' || state() === 'empty')) { <a class="all" [routerLink]="viewAll()">View All</a> }
      </header>
      @switch (state()) {
        @case ('loading') { <div class="sk" role="status" [attr.aria-label]="'Loading ' + title()"></div> }
        @case ('error') {
          <div class="msg" role="alert">
            <p>{{ title() }} could not be loaded.</p>
            <app-button variant="secondary" size="sm" (click)="retry.emit()">Try again</app-button>
          </div>
        }
        @case ('empty') {
          <div class="msg" role="status"><app-icon name="info" [size]="18" /><p>{{ emptyText() }}</p></div>
        }
        @default { <ng-content /> }
      }
    </section>
  `,
})
export class DashPanelComponent {
  readonly title = input.required<string>();
  readonly state = input.required<'loading' | 'ready' | 'empty' | 'error'>();
  readonly emptyText = input('');
  /** A "View All" link in the header (shown while the panel has content or is empty, never while loading or failed). */
  readonly viewAll = input<string | null>(null);
  readonly retry = output<void>();
}
