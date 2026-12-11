import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../../../shared/components/icon/icon.component';
import { STEPS, WHY } from '../../../config/landing.content';
import { RevealDirective } from '../../../directives/reveal.directive';

/** "How it works" and "Why SMSS". */
@Component({
  selector: 'app-landing-journey',
  imports: [RouterLink, IconComponent, RevealDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './journey.component.scss',
  template: `
    <section id="how-it-works" class="lp-section lp-wrap workflow" aria-labelledby="how-title">
      <div>
        <p class="lp-eyebrow">Get started with SMSS</p>
        <h2 id="how-title" class="lp-h2">From setup to <br /><span>school-wide clarity.</span></h2>
        <p class="lp-lead">Get your school workspace ready in a few clear steps. No server installation or infrastructure to manage.</p>
        <a class="lp-btn lp-btn-dark" routerLink="/contact">Talk to our team <span aria-hidden="true">↗</span></a>
      </div>
      <ol>
        @for (s of steps; track s.title; let i = $index) {
          <li appReveal>
            <span class="num" aria-hidden="true">0{{ i + 1 }}</span>
            <div><h3>{{ s.title }}</h3><p>{{ s.text }}</p></div>
          </li>
        }
      </ol>
    </section>

    <section id="about" class="lp-section lp-alt" aria-labelledby="why-title">
      <div class="lp-wrap">
        <div class="lp-center">
          <p class="lp-eyebrow">Why schools choose SMSS</p>
          <h2 id="why-title" class="lp-h2">Technology that feels <br /><span>easy to work with.</span></h2>
        </div>
        <ul class="why">
          @for (w of why; track w.title) {
            <li appReveal><app-icon [name]="w.icon" [size]="22" /><h3>{{ w.title }}</h3><p>{{ w.text }}</p></li>
          }
        </ul>
      </div>
    </section>
  `,
})
export class JourneyComponent {
  protected readonly steps = STEPS;
  protected readonly why = WHY;
}
