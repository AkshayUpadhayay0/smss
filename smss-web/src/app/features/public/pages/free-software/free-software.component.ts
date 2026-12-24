import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CORE_MODULES, PAID_MODULES } from '../../config/plans';
import { SOFTWARE_PAGES } from '../../config/software';
import { FREE_PAGE } from './free-software.content';

/** /free-school-management-software: free to start: the core modules, the paid add-ons and how use is charged. The lists come from config/plans.ts. Prerendered. */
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

      <section data-core>
        <h2>What you can use from the start</h2>
        <ul>
          @for (m of core; track m.name) {
            <li><strong>{{ m.name }}</strong>: {{ m.text }}</li>
          }
        </ul>
        <p>Dashboards, the school profile, school setup (academic years, classes, sections and subjects) and student ID cards come with them.</p>
      </section>

      <section data-paid>
        <h2>{{ paid.length }} modules are paid add-ons</h2>
        <ul>
          @for (m of paid; track m.name) {
            <li><strong>{{ m.name }}</strong>: {{ m.text }}</li>
          }
        </ul>
        @for (a of page.addOns; track a) {
          <p>{{ a }}</p>
        }
      </section>

      <section data-charging>
        <h2>How use is charged</h2>
        <p data-rule>{{ page.rule }}</p>
        <ul>
          @for (c of page.charging; track c) {
            <li>{{ c }}</li>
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
  protected readonly core = CORE_MODULES;
  protected readonly paid = PAID_MODULES;
  protected readonly related = FREE_PAGE.related.map((r) => ({ ...r, name: SOFTWARE_PAGES.find((p) => p.slug === r.slug)!.name }));
}
