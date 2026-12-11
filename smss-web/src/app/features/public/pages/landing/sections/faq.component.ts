import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FAQ } from '../../../config/landing.content';

@Component({
  selector: 'app-landing-faq',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="faq" class="lp-section lp-wrap layout" aria-labelledby="faq-title">
      <div>
        <p class="lp-eyebrow">Good questions, clear answers</p>
        <h2 id="faq-title" class="lp-h2">Things schools <br /><span>often ask us.</span></h2>
        <p class="lp-lead">Still deciding if SMSS is right for your institution? Here are a few helpful starting points.</p>
        <a class="lp-link" routerLink="/contact">Have another question? Talk to us ↗</a>
      </div>
      <div class="list">
        @for (f of faq; track f.question; let first = $first) {
          <details [open]="first">
            <summary>{{ f.question }}<span aria-hidden="true">+</span></summary>
            <p>{{ f.answer }}</p>
          </details>
        }
      </div>
    </section>
  `,
  styles: `
    :host { display: block; }
    .layout { display: grid; grid-template-columns: 0.8fr 1.2fr; gap: clamp(2rem, 6vw, 5rem); align-items: start; }
    .lp-lead { max-width: 340px; margin-bottom: 1.4rem; }
    .list { border-top: 1px solid var(--lp-line); }
    details { border-bottom: 1px solid var(--lp-line); }
    summary { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: 1.2rem 0; font-weight: 700; font-size: 0.95rem; cursor: pointer; list-style: none; }
    summary::-webkit-details-marker { display: none; }
    summary:focus-visible { outline: 3px solid var(--lp-purple); outline-offset: 2px; }
    summary span { display: grid; place-items: center; flex: none; width: 26px; height: 26px; border-radius: 50%; background: #f0efff; color: var(--lp-purple); font-size: 1.1rem; }
    details[open] summary span { transform: rotate(45deg); }
    details p { margin: -0.25rem 2rem 1.2rem 0; font-size: 0.875rem; line-height: 1.8; color: var(--lp-muted); }
    @media (max-width: 760px) { .layout { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class FaqComponent {
  protected readonly faq = FAQ;
}
