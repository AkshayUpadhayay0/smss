import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { MAP_CONFIG } from '../../../../core/config/map.config';
import { LEAFLET_LOADER } from '../../../../core/utils/leaflet-loader';
import { LandingComponent } from './landing.component';

const SETTINGS = `${environment.apiUrl}/api/public/site-settings`;
const MAP = `${environment.apiUrl}/api/public/school-map`;
const ok = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });

describe('LandingComponent', () => {
  let http: HttpTestingController;
  let markers: { at: unknown; options: { interactive?: boolean; keyboard?: boolean; icon?: { html: string; iconAnchor: number[] } } }[];
  let tiles: { url: string; attribution?: string }[];
  let popups: number;

  const fakeLeaflet = () => {
    const map = { fitBounds: () => map, remove: () => undefined };
    return {
      Browser: { mobile: false },
      map: () => map,
      tileLayer: (url: string, o: { attribution?: string }) => ({ addTo: () => void tiles.push({ url, attribution: o.attribution }) }),
      divIcon: (o: object) => o,
      marker: (at: unknown, options: object) => ({
        addTo: () => void markers.push({ at, options }),
        bindPopup: () => void popups++,
        bindTooltip: () => void popups++,
      }),
    };
  };

  async function open(): Promise<ComponentFixture<LandingComponent>> {
    markers = [];
    tiles = [];
    popups = 0;
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: LEAFLET_LOADER, useValue: async () => fakeLeaflet() }],
    });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(LandingComponent);
    f.detectChanges();
    await f.whenStable();
    return f;
  }
  const el = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  const text = (f: ComponentFixture<unknown>) => (el(f).textContent ?? '').replace(/\s+/g, ' ');

  it('has the design sections, and no testimonials, prices or stray "\\n"', async () => {
    const f = await open();
    for (const id of ['features', 'modules', 'how-it-works', 'about', 'schools', 'faq', 'contact']) expect(el(f).querySelector(`#${id}`), id).not.toBeNull();
    expect(el(f).querySelectorAll('h1').length).toBe(1);
    expect(text(f)).not.toMatch(/testimonial|DEMO MAP|\\n|pricing|per month/i);
    expect(text(f)).toContain('Sample data');
    expect(el(f).querySelector('#contact app-enquiry-form')).not.toBeNull();
    expect(el(f).querySelector('a[href="/register"]')!.textContent).toContain('Register free');
  });

  it('marks the paid features', async () => {
    const f = await open();
    const card = (title: string) => [...el(f).querySelectorAll('#modules li')].find((li) => li.querySelector('h3')!.textContent!.includes(title))!;
    expect(card('Examinations').querySelector('.lp-paid')!.textContent).toBe('Paid');
    expect(card('Fees & finance').querySelector('.lp-paid')!.textContent).toBe('Finance is paid');
    expect(card('Attendance').querySelector('.lp-paid')).toBeNull();
    expect(text(f)).toContain('Also paid: Inventory, Transfer certificates and Section change.');
  });

  it('filters the module cards', async () => {
    const f = await open();
    const cards = () => el(f).querySelectorAll('#modules li').length;
    expect(cards()).toBe(8);
    [...el(f).querySelectorAll<HTMLButtonElement>('#modules button')].find((b) => b.textContent!.trim() === 'Communication')!.click();
    f.detectChanges();
    expect(cards()).toBe(2);
  });

  it('takes the trial length from the pricing setting, and says nothing without one', async () => {
    let f = await open();
    expect(el(f).querySelector('[data-trial]')).toBeNull();
    http.expectOne(SETTINGS).flush(ok({ trialDays: 45 }));
    f.detectChanges();
    expect(el(f).querySelector('[data-trial]')!.textContent).toContain('45-day free trial');

    TestBed.resetTestingModule();
    f = await open();
    http.expectOne(SETTINGS).flush(ok({ trialDays: null }));
    f.detectChanges();
    expect(el(f).querySelector('[data-trial]')).toBeNull();
  });

  it('draws one red location pin per point, nothing clickable, on the hybrid layers with attribution', async () => {
    const f = await open();
    http.expectOne(MAP).flush(ok([{ latitude: 30.316, longitude: 78.032 }, { latitude: 26.847, longitude: 80.946 }]));
    f.detectChanges();
    expect(tiles.map((t) => t.url)).toEqual([...MAP_CONFIG.publicLayers]);
    expect(tiles.map((t) => t.attribution)).toEqual([MAP_CONFIG.publicAttribution, undefined, undefined]);
    expect(markers.map((m) => m.at)).toEqual([[30.316, 78.032], [26.847, 80.946]]);
    expect(markers.every((m) => m.options.interactive === false && m.options.keyboard === false)).toBe(true);
    // the pin's tip, not its middle, sits on the school
    expect(markers.every((m) => m.options.icon!.html.includes('#dc2626') && String(m.options.icon!.iconAnchor) === '14,40')).toBe(true);
    expect(popups).toBe(0);
  });

  it('stays quiet when the map points cannot be read', async () => {
    const f = await open();
    http.expectOne(MAP).flush('down', { status: 500, statusText: 'x' });
    f.detectChanges();
    expect(markers).toEqual([]);
    expect(text(f)).not.toContain('Each red pin');
  });
});
