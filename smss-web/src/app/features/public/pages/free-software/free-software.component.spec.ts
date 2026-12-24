import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FEATURES } from '../../../../core/config/features';
import { PLAN_MODULES } from '../../config/plans';
import { MODULES, OTHER_PAID } from '../../config/landing.content';
import { SOFTWARE_PAGES } from '../../config/software';
import { PUBLIC_ROUTES } from '../../public.routes';
import { FreeSoftwarePageComponent } from './free-software.component';

describe('Free school management software page', () => {
  async function render(): Promise<HTMLElement> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(FreeSoftwarePageComponent);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }
  const names = (el: HTMLElement, list: string) => [...el.querySelectorAll(`[${list}] li strong`)].map((s) => s.textContent!.trim()).sort();
  const planned = (plan: 'free' | 'paid') => Object.values(FEATURES).filter((c) => PLAN_MODULES[c].plan === plan).map((c) => PLAN_MODULES[c].name).sort();

  it('lists every feature of the lock exactly once, as free or as paid', async () => {
    const el = await render();
    expect(names(el, 'data-free')).toEqual(planned('free'));
    expect(names(el, 'data-paid')).toEqual(planned('paid'));
    expect(names(el, 'data-free').length + names(el, 'data-paid').length).toBe(Object.values(FEATURES).length);
  });

  it('has one h1, both calls to action and links to the software pages', async () => {
    const el = await render();
    expect(el.querySelectorAll('h1').length).toBe(1);
    const hrefs = [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('/register');
    expect(hrefs).toContain('/request-demo');
    for (const p of SOFTWARE_PAGES) expect(hrefs).toContain(`/software/${p.slug}`);
  });

  it('says nothing that the rest of the site contradicts about paid modules', () => {
    // the home page marks and the software pages agree with the plan list
    expect(OTHER_PAID).toBe('Inventory, Section change and Transfer certificates');
    expect(MODULES.find((m) => m.title === 'Examinations')!.paid).toBeTruthy();
    expect(MODULES.find((m) => m.title === 'Fees & finance')!.paid).toBeTruthy();
    expect(SOFTWARE_PAGES.filter((p) => p.paid).map((p) => p.slug)).toEqual(['report-cards']);
  });

  it('offers a price of 0 for the free modules only and names the paid ones as paid', () => {
    const data = PUBLIC_ROUTES.find((r) => r.path === 'free-school-management-software')!.data!['seo'];
    const app = (data.jsonLd as any[]).find((j) => j['@type'] === 'SoftwareApplication');
    expect(app.offers.price).toBe('0');
    const [free, paid] = app.offers.description.split('Not included:');
    for (const c of Object.values(FEATURES)) {
      expect(PLAN_MODULES[c].plan === 'free' ? free : paid).toContain(PLAN_MODULES[c].name);
    }
  });
});
