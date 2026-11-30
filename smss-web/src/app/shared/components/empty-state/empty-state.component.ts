import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { IconName } from '../icon/icons';

/** The one empty-state look: a calm, centred message inside a card or a list (an icon, a short title, an optional line of explanation). */
@Component({
  selector: 'app-empty-state',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty" role="status">
      @if (icon()) { <app-icon [name]="icon()!" [size]="24" /> }
      <p class="title">{{ title() }}</p>
      @if (message()) { <p class="message">{{ message() }}</p> }
    </div>
  `,
  styles: `
    :host { display: block; }
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-6) var(--space-4);
      text-align: center;
      color: var(--color-text-muted);
      border: 1px dashed var(--color-border);
      border-radius: var(--radius-md);
      background: var(--color-surface-muted);
    }
    .title { font-weight: var(--weight-medium); color: var(--color-text); }
    .message { font-size: var(--text-sm); }
  `,
})
export class EmptyStateComponent {
  readonly title = input.required<string>();
  readonly message = input<string>();
  readonly icon = input<IconName>();
}
