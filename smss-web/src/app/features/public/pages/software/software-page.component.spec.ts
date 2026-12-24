import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SOFTWARE_PAGES } from '../../config/software';
import { PUBLIC_ROUTES } from '../../public.routes';
import { SoftwarePageComponent } from './software-page.component';

describe('SoftwarePageComponent', () => {
  for (const page of SOFTWARE_PAGES) {
    it(`${page.slug}: one h1, an FAQ, both calls to action and links to other pages`, () => {
      TestBed.configureTestingModule({ providers: [provideRouter([])] });
      const f = TestBed.createComponent(SoftwarePageComponent);
      f.componentRef.setInput('page', page);
      f.detectChanges();
      const el = f.nativeElement as HTMLElement;
      const hrefs = [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));

      expect(el.querySelectorAll('h1').length).toBe(1);
      expect(el.querySelectorAll('.faq h3').length).toBeGreaterThanOrEqual(3);
      expect(hrefs).toContain('/request-demo');
      expect(hrefs).toContain('/register');
      for (const r of page.related) expect(hrefs).toContain(`/software/${r.slug}`);
      expect(page.related.map((r) => r.slug)).not.toContain(page.slug);
    });
  }

  it('each page has its own title, description and h1, and every page is linked from another', () => {
    for (const key of ['title', 'description', 'h1', 'intro'] as const) expect(new Set(SOFTWARE_PAGES.map((p) => p[key])).size).toBe(SOFTWARE_PAGES.length);
    const linked = new Set(SOFTWARE_PAGES.flatMap((p) => p.related.map((r) => r.slug)));
    expect(SOFTWARE_PAGES.filter((p) => !linked.has(p.slug))).toEqual([]);
  });

  it('every page has an indexable route with a breadcrumb list', () => {
    for (const page of SOFTWARE_PAGES) {
      const seo = PUBLIC_ROUTES.find((r) => r.path === `software/${page.slug}`)!.data!['seo'];
      expect(seo.index).toBe(true);
      expect(seo.path).toBe(`/software/${page.slug}`);
      const crumbs = seo.jsonLd[0];
      expect(crumbs['@type']).toBe('BreadcrumbList');
      expect(crumbs.itemListElement.at(-1).name).toBe(page.name);
    }
  });

  it('marks report cards as paid', () => {
    expect(SOFTWARE_PAGES.find((p) => p.slug === 'report-cards')!.paid).toBeTruthy();
  });
});
