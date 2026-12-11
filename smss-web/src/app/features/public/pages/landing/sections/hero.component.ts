import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DashboardPreviewComponent } from './dashboard-preview.component';

@Component({
  selector: 'app-landing-hero',
  imports: [RouterLink, DashboardPreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="lp-wrap hero" aria-labelledby="hero-title">
      <div>
        <p class="lp-eyebrow">School operations, in sync</p>
        <h1 id="hero-title">Give your school <br />the <span>clarity to grow.</span></h1>
        <p class="lp-lead">
          Less time managing paperwork. More time making a difference. Bring admissions, student records, attendance and fees together in one secure
          workspace, with examinations as a paid add-on.
        </p>
        <div class="actions">
          <a class="lp-btn lp-btn-primary" routerLink="/register">Register free <span aria-hidden="true">↗</span></a>
          <a class="lp-btn lp-btn-line" routerLink="/" fragment="contact">Book a personal demo</a>
          <a class="lp-link" routerLink="/" fragment="modules">Explore the platform</a>
        </div>
        @if (trialDays(); as days) {
          <p class="trial" data-trial><strong>{{ days }}-day free trial.</strong> Nothing to install.</p>
        }
        <p class="proof"><strong>Made for the people behind every school</strong>Admins · Teachers · Accountants · Families</p>
      </div>
      <app-dashboard-preview />
    </section>
  `,
  styles: `
    :host { display: block; overflow: hidden; }
    .hero { display: grid; grid-template-columns: 0.9fr 1.1fr; align-items: center; gap: 2rem; padding-block: clamp(2.5rem, 6vw, 4.5rem); }
    h1 { margin: 1.3rem 0 1.1rem; font-size: clamp(2.5rem, 5vw, 3.75rem); font-weight: 800; line-height: 1.1; letter-spacing: -0.045em; }
    h1 span { color: var(--lp-purple); }
    .lp-lead { max-width: 480px; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.9rem; margin-top: 1.8rem; }
    .trial { margin: 0.8rem 0 0; font-size: 0.85rem; color: var(--lp-muted); }
    .trial strong { color: #15803d; }
    .proof { margin: 2.2rem 0 0; font-size: 0.8rem; color: var(--lp-muted); }
    .proof strong { display: block; color: var(--lp-ink); }
    @media (max-width: 950px) { .hero { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class HeroComponent {
  readonly trialDays = input<number | null>(null);
}
