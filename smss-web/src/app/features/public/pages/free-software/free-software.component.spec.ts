import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FEATURES } from '../../../../core/config/features';
import { FREE_UNTIL_SUBSCRIPTION, PLAN_MODULES } from '../../config/plans';
import { FAQ, MODULES, OTHER_PAID } from '../../config/landing.content';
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
  const planned = (plan: 'core' | 'paid') => Object.values(FEATURES).filter((c) => PLAN_MODULES[c].plan === plan).map((c) => PLAN_MODULES[c].name).sort();

  it('lists every feature of the lock exactly once, as core or as paid', async () => {
    const el = await render();
    expect(names(el, 'data-core')).toEqual(planned('core'));
    expect(names(el, 'data-paid')).toEqual(planned('paid'));
    expect(names(el, 'data-core').length + names(el, 'data-paid').length).toBe(Object.values(FEATURES).length);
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

  it('says what you can use, then the paid add-ons, then how use is charged', async () => {
    const el = await render();
    const headings = [...el.querySelectorAll('h2')].map((h) => h.textContent!.trim());
    expect(headings.slice(0, 3)).toEqual(['What you can use from the start', '5 modules are paid add-ons', 'How use is charged']);
    const charging = el.querySelector('[data-charging]')!.textContent!;
    expect(charging).toContain('billed per student');
    expect(el.querySelector('[data-rule]')!.textContent).toBe(FREE_UNTIL_SUBSCRIPTION);
    expect(el.textContent).not.toMatch(/free forever|storage quota/i);
  });

  it('states the same billing promise in both FAQs', async () => {
    expect(FREE_UNTIL_SUBSCRIPTION).toBe(
      'You can use SMSS free until we set up a subscription with your school. We agree the terms with you first, and give you 30 days’ written notice before the first invoice. Nothing is charged automatically.',
    );
    const el = await render();
    expect(el.querySelector('.faq')!.textContent).toContain(FREE_UNTIL_SUBSCRIPTION);
    expect(FAQ.find((f) => f.question === 'Is SMSS free?')!.answer).toContain(FREE_UNTIL_SUBSCRIPTION);
    expect(el.textContent).not.toMatch(/continued use/i);
  });

  it('publishes no price or offer in its structured data', () => {
    const data = PUBLIC_ROUTES.find((r) => r.path === 'free-school-management-software')!.data!['seo'];
    expect(JSON.stringify(data.jsonLd)).not.toMatch(/Offer|"price/);
  });
});
