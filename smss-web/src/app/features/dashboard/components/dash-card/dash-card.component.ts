import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../../shared/components';
import { DashboardCard, cardTitle } from '../../utils/school-admin-dashboard-format';

/**
 * One soft-coloured figure of the School Admin dashboard: icon, label, big value, small caption. It opens its report or list when it has a link.
 * Colour carries meaning: amber only for something that needs attention, green for OK, violet / blue / grey for plain information.
 */
@Component({
  selector: 'app-dash-card',
  imports: [RouterLink, NgTemplateOutlet, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './dash-card.component.scss',
  template: `
    @let c = card();
    <ng-template #body>
      <span class="ico"><app-icon [name]="c.icon" [size]="compact() ? 20 : 22" /></span>
      <span class="txt">
        <span class="label">{{ c.label }}</span>
        <strong [class.small]="c.muted">{{ c.value }}</strong>
        <small class="note">{{ c.note }}</small>
        @if (c.detail) { <small class="detail" data-detail>{{ c.detail }}</small> }
        @if (c.sub) { <small data-sub>{{ c.sub }}</small> }
        @if (c.explain) { <small class="explain" data-explain>{{ c.explain }}</small> }
      </span>
    </ng-template>
    @if (c.link; as link) {
      <a class="card link" [class]="classes()" [routerLink]="link.path" [queryParams]="link.query" [attr.title]="title()" [attr.data-card]="c.id">
        <ng-container [ngTemplateOutlet]="body" />
      </a>
    } @else {
      <div class="card" [class]="classes()" [attr.title]="title()" [attr.data-card]="c.id">
        <ng-container [ngTemplateOutlet]="body" />
      </div>
    }
  `,
})
export class DashCardComponent {
  readonly card = input.required<DashboardCard>();
  /** The smaller row under the key figures. */
  readonly compact = input(false);

  protected readonly title = computed(() => cardTitle(this.card()));
  protected readonly classes = computed(() => `${this.card().tone}${this.compact() ? ' compact' : ''}${this.card().muted ? ' muted-card' : ''}`);
}
