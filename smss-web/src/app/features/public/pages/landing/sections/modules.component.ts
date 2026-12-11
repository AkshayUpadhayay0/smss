import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../../../shared/components/icon/icon.component';
import { MODULES, MODULE_FILTERS, ModuleCategory, OTHER_PAID } from '../../../config/landing.content';
import { RevealDirective } from '../../../directives/reveal.directive';

@Component({
  selector: 'app-landing-modules',
  imports: [RouterLink, IconComponent, RevealDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './modules.component.scss',
  template: `
    <section id="modules" class="lp-section lp-alt" aria-labelledby="modules-title">
      <div class="lp-wrap">
        <p class="lp-eyebrow">The tools you need</p>
        <h2 id="modules-title" class="lp-h2">Every part of school life, <br /><span>working together.</span></h2>
        <p class="lp-lead intro">Start with the essentials. Each module connects to the same school records, helping reduce duplicate work and keep information consistent.</p>

        <div class="toolbar">
          <div class="filters" role="group" aria-label="Filter modules">
            @for (f of filters; track f.value) {
              <button type="button" [class.active]="filter() === f.value" [attr.aria-pressed]="filter() === f.value" (click)="filter.set(f.value)">{{ f.label }}</button>
            }
          </div>
          <p class="count" aria-live="polite">Showing {{ visible().length }} modules</p>
        </div>

        <ul class="grid">
          @for (m of visible(); track m.title) {
            <li appReveal [class.highlight]="m.highlight">
              <span class="icon"><app-icon [name]="m.icon" [size]="18" /></span>
              <h3>{{ m.title }} @if (m.paid) {<span class="lp-paid">{{ m.paid }}</span>}</h3>
              <p>{{ m.text }}</p>
              <a class="lp-link" routerLink="/" fragment="contact" [attr.aria-label]="'Ask us about ' + m.title">Ask us about it ↗</a>
            </li>
          }
        </ul>
        <p class="note"><span class="lp-paid">Paid</span> features are switched on for a school by SMSS. Also paid: {{ otherPaid }}.</p>
      </div>
    </section>
  `,
})
export class ModulesComponent {
  protected readonly filters = MODULE_FILTERS;
  protected readonly otherPaid = OTHER_PAID;
  protected readonly filter = signal<ModuleCategory | 'all'>('all');
  protected readonly visible = computed(() => MODULES.filter((m) => this.filter() === 'all' || m.category === this.filter()));
}
