import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FREE_MODULES, PAID_MODULES } from '../../config/plans';
import { SOFTWARE_PAGES } from '../../config/software';
import { FREE_PAGE } from './free-software.content';

/** /free-school-management-software: what is free forever, what is paid. The lists come from config/plans.ts. Prerendered. */
@Component({
  selector: 'app-free-software-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../software/software-page.component.scss',
  template: `
    <article class="lp-wrap page">
      <nav class="crumbs" aria-label="Breadcrumb">
        <ol>
          <li><a routerLink="/">Home</a></li>
          <li aria-current="page">{{ page.name }}</li>
        </ol>
      </nav>

      <h1>{{ page.h1 }}</h1>
      <p class="intro">{{ page.intro }}</p>
      <p class="actions">
        <a class="lp-btn lp-btn-primary" routerLink="/register">Register free</a>
        <a class="lp-btn lp-btn-line" routerLink="/request-demo">Request a demo</a>
      </p>

      <section data-free>
        <h2>What is free forever</h2>
        <ul>
          @for (m of free; track m.name) {
            <li><strong>{{ m.name }}</strong>: {{ m.text }}</li>
          }
        </ul>
        <p>Dashboards, the school profile, school setup (academic years, classes, sections and subjects) and student ID cards are free too.</p>
      </section>

      <section data-paid>
        <h2>What is paid</h2>
        <p>These are locked until SMSS switches them on for your school.</p>
        <ul>
          @for (m of paid; track m.name) {
            <li><strong>{{ m.name }}</strong>: {{ m.text }}</li>
          }
        </ul>
      </section>

      <section>
        <h2>What the free trial includes</h2>
        <ul>
          @for (t of page.trial; track t) {
            <li>{{ t }}</li>
          }
        </ul>
      </section>

      <section>
        <h2>Limits to know before you start</h2>
        <ul>
          @for (l of page.limits; track l) {
            <li>{{ l }}</li>
          }
        </ul>
      </section>

      <section class="faq">
        <h2>Frequently asked questions</h2>
        @for (f of page.faq; track f.question) {
          <h3>{{ f.question }}</h3>
          <p>{{ f.answer }}</p>
        }
      </section>

      <section class="cta">
        <h2>Start with your own school</h2>
        <p class="actions">
          <a class="lp-btn lp-btn-primary" routerLink="/register">Register free</a>
          <a class="lp-btn lp-btn-line" routerLink="/request-demo">Request a demo</a>
        </p>
      </section>

      <nav aria-label="Related pages">
        <h2>Read about each part</h2>
        <ul>
          @for (r of related; track r.slug) {
            <li><a class="lp-link" [routerLink]="['/software', r.slug]">{{ r.name }}</a>: {{ r.text }}</li>
          }
        </ul>
      </nav>
    </article>
  `,
})
export class FreeSoftwarePageComponent {
  protected readonly page = FREE_PAGE;
  protected readonly free = FREE_MODULES;
  protected readonly paid = PAID_MODULES;
  protected readonly related = FREE_PAGE.related.map((r) => ({ ...r, name: SOFTWARE_PAGES.find((p) => p.slug === r.slug)!.name }));
}
