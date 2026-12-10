import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FEATURE_LOCKED_MESSAGE } from '../../core/config/features';
import { CardComponent } from '../../shared/components/card/card.component';
import { IconComponent } from '../../shared/components/icon/icon.component';

/** Where a locked feature's URL ends up (staff). It has no redirect of its own. */
@Component({
  selector: 'app-feature-locked',
  imports: [CardComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-card>
      <div class="locked" data-feature-locked>
        <app-icon name="lock" [size]="32" />
        <h1>Paid feature</h1>
        <p>{{ message }}</p>
      </div>
    </app-card>
  `,
  styles: `
    .locked { display: grid; justify-items: center; gap: 8px; padding: 48px 16px; text-align: center; }
    h1 { margin: 0; font-size: 1.25rem; }
    p { margin: 0; color: var(--color-text-muted, #6b7280); }
  `,
})
export class FeatureLockedComponent {
  protected readonly message = FEATURE_LOCKED_MESSAGE;
}
