import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SchoolMapComponent } from './school-map.component';

@Component({
  selector: 'app-landing-schools',
  imports: [RouterLink, SchoolMapComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="schools" class="lp-section lp-alt" aria-labelledby="schools-title">
      <div class="lp-wrap">
        <div class="lp-center intro">
          <p class="lp-eyebrow">A platform for every school</p>
          <h2 id="schools-title" class="lp-h2">Where your school goes, <br /><span>SMSS grows with you.</span></h2>
          <p class="lp-lead">Bring your school community together with one connected platform for everyday operations.</p>
        </div>
        <div class="frame">
          <app-school-map />
          <div class="bottom">
            <p><strong>One platform.</strong> Admissions, academics, fees and communication, working together.</p>
            <a class="lp-link" routerLink="/" fragment="modules">Explore all modules ↗</a>
          </div>
        </div>
      </div>
    </section>
  `,
  styles: `
    :host { display: block; }
    .intro { margin-bottom: 2rem; }
    .frame { max-width: 930px; margin: 0 auto; }
    .bottom { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.75rem; margin-top: 1.25rem; padding-top: 1.25rem; border-top: 1px solid var(--lp-line); }
    .bottom p { margin: 0; font-size: 0.85rem; color: var(--lp-muted); }
    .bottom strong { color: var(--lp-ink); }
  `,
})
export class SchoolsSectionComponent {}
