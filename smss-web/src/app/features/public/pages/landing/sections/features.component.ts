import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IconComponent } from '../../../../../shared/components/icon/icon.component';
import { AUDIENCES, FEATURES } from '../../../config/landing.content';
import { RevealDirective } from '../../../directives/reveal.directive';

/** The "one workspace for" strip and the three feature cards. */
@Component({
  selector: 'app-landing-features',
  imports: [IconComponent, RevealDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './features.component.scss',
  template: `
    <div class="strip">
      <ul class="lp-wrap">
        <li class="label">One workspace for</li>
        @for (a of audiences; track a) {<li>{{ a }}</li>}
      </ul>
    </div>

    <section id="features" class="lp-section lp-wrap" aria-labelledby="features-title">
      <div class="lp-center">
        <p class="lp-eyebrow">A better way to run school</p>
        <h2 id="features-title" class="lp-h2">Everything connected. <br /><span>Nothing complicated.</span></h2>
        <p class="lp-lead">SMSS brings everyday school operations into one organised platform, so your team can spend less time switching tools and more time supporting students.</p>
      </div>
      <div class="grid">
        @for (f of features; track f.title; let i = $index) {
          <article appReveal [class.large]="i === 0">
            <div class="head"><span [class]="'icon ' + f.tone"><app-icon [name]="f.icon" [size]="20" /></span><span class="kicker">{{ f.kicker }}</span></div>
            <h3>{{ f.title }}</h3>
            <p>{{ f.text }}</p>
            <ul class="chips">@for (c of f.chips; track c) {<li>{{ c }}</li>}</ul>
          </article>
        }
      </div>
    </section>
  `,
})
export class FeaturesComponent {
  protected readonly audiences = AUDIENCES;
  protected readonly features = FEATURES;
}
