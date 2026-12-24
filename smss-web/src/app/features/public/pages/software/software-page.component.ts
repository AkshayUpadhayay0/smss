import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SOFTWARE_PAGES, SoftwarePage } from '../../config/software';

/** A /software/... page. The words come from route data (`page`); prerendered like the other public pages. */
@Component({
  selector: 'app-software-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './software-page.component.scss',
  template: `
    <article class="lp-wrap page">
      <nav class="crumbs" aria-label="Breadcrumb">
        <ol>
          <li><a routerLink="/">Home</a></li>
          @if (page().slug !== 'school-erp') {
            <li><a routerLink="/software/school-erp">School ERP</a></li>
          }
          <li aria-current="page">{{ page().name }}</li>
        </ol>
      </nav>

      <h1>{{ page().h1 }}</h1>
      @if (page().paid; as paid) {
        <p><span class="lp-paid">{{ paid }}</span></p>
      }
      <p class="intro">{{ page().intro }}</p>
      <p class="actions">
        <a class="lp-btn lp-btn-primary" routerLink="/request-demo">Request a demo</a>
        <a class="lp-btn lp-btn-line" routerLink="/register">Register your school</a>
      </p>

      @for (s of page().sections; track s.heading) {
        <section>
          <h2>{{ s.heading }}</h2>
          @if (s.text) {
            <p>{{ s.text }}</p>
          }
          @if (s.points) {
            <ul>
              @for (p of s.points; track p) {
                <li>{{ p }}</li>
              }
            </ul>
          }
        </section>
      }

      <section class="faq">
        <h2>Frequently asked questions</h2>
        @for (f of page().faq; track f.question) {
          <h3>{{ f.question }}</h3>
          <p>{{ f.answer }}</p>
        }
      </section>

      <section class="cta">
        <h2>See it with your school in mind</h2>
        <p class="actions">
          <a class="lp-btn lp-btn-primary" routerLink="/request-demo">Request a demo</a>
          <a class="lp-btn lp-btn-line" routerLink="/register">Register your school</a>
        </p>
      </section>

      <nav aria-label="Related pages">
        <h2>Related</h2>
        <ul>
          @for (r of related(); track r.slug) {
            <li><a class="lp-link" [routerLink]="['/software', r.slug]">{{ r.name }}</a>: {{ r.text }}</li>
          }
        </ul>
      </nav>
    </article>
  `,
})
export class SoftwarePageComponent {
  readonly page = input.required<SoftwarePage>();
  protected readonly related = computed(() =>
    this.page().related.map((r) => ({ ...r, name: SOFTWARE_PAGES.find((p) => p.slug === r.slug)!.name })),
  );
}
