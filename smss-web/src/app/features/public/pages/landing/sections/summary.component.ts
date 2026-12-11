import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IMPACT, PILLS } from '../../../config/landing.content';

/** The dark "less admin, more impact" band and the row of module pills. */
@Component({
  selector: 'app-landing-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './summary.component.scss',
  template: `
    <section class="impact" aria-labelledby="impact-title">
      <div class="lp-wrap inner">
        <div>
          <p class="lp-eyebrow">The SMSS advantage</p>
          <h2 id="impact-title" class="lp-h2">Less admin. <br /><span>More impact.</span></h2>
          <p class="lead">Everything your school team needs, thoughtfully brought together.</p>
        </div>
        <ul class="items">
          @for (i of impact; track i.title; let n = $index) {
            <li><span class="num" aria-hidden="true">0{{ n + 1 }}</span><b>{{ i.title }} @if (i.paid) {<span class="lp-paid">{{ i.paid }}</span>}</b><small>{{ i.text }}</small></li>
          }
        </ul>
      </div>
    </section>

    <section class="together" aria-labelledby="together-title">
      <div class="lp-wrap">
        <p class="lp-eyebrow">One connected platform</p>
        <h2 id="together-title" class="lp-h2">All the moving parts <br /><span>of your school, together.</span></h2>
        <p class="lp-lead">From the front office to the classroom, bring everyday school workflows into one organised place.</p>
        <ul class="pills">
          @for (p of pills; track p.title) {
            <li>{{ p.title }} @if (p.paid) {<span class="lp-paid">{{ p.paid }}</span>}</li>
          }
        </ul>
      </div>
    </section>
  `,
})
export class SummaryComponent {
  protected readonly impact = IMPACT;
  protected readonly pills = PILLS;
}
