import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAP_CONFIG } from '../../../../../core/config/map.config';
import { LEAFLET_LOADER } from '../../../../../core/utils/leaflet-loader';
import { PublicSiteService } from '../../../services/public-site.service';

/** A location pin drawn inline (no image file to load); its tip is the school's position. */
const PIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="40" viewBox="0 0 28 40" aria-hidden="true">' +
  '<path d="M14 1C6.8 1 1 6.8 1 14c0 9.5 13 25 13 25s13-15.5 13-25C27 6.8 21.2 1 14 1z" fill="#dc2626" stroke="#fff" stroke-width="2"/>' +
  '<circle cx="14" cy="14" r="5" fill="#fff"/></svg>';

/**
 * The home page's map of India with one red location pin per school that agreed to appear: no names, no popups, nothing to click.
 * Browser only, and only when the section comes near the screen, so a visitor who never scrolls there asks the tile server for nothing
 * (tiles and their terms: see map.config.ts). If anything fails the map stays empty; the rest of the page is untouched.
 */
@Component({
  selector: 'app-school-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="map" #map role="region" aria-label="Map of India with a marker for each school that agreed to appear"></div>
    @if (shown() > 0) {
      <p class="caption">Each red pin is a school that agreed to appear here.</p>
    }
  `,
  styles: `
    :host { display: block; }
    .map { height: clamp(320px, 55vw, 480px); border: 1px solid var(--lp-line); border-radius: 16px; background: #eef0f8; isolation: isolate; }
    .caption { margin: 0.6rem 0 0; text-align: center; font-size: 0.8rem; color: var(--lp-muted); }
  `,
})
export class SchoolMapComponent {
  private readonly loader = inject(LEAFLET_LOADER);
  private readonly service = inject(PublicSiteService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly mapElement = viewChild.required<ElementRef<HTMLElement>>('map');
  private destroyed = false;

  protected readonly shown = signal(0);

  constructor() {
    this.destroyRef.onDestroy(() => (this.destroyed = true));
    afterNextRender(() => {
      const el = this.mapElement().nativeElement;
      if (typeof IntersectionObserver === 'undefined') {
        void this.draw(el);
        return;
      }
      const observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          observer.disconnect();
          void this.draw(el);
        },
        { rootMargin: '200px' },
      );
      observer.observe(el);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  private async draw(el: HTMLElement): Promise<void> {
    try {
      const L = await this.loader();
      if (this.destroyed) return;
      // No wheel zoom and, on touch screens, no dragging: scrolling the page must not get caught in the map. The zoom buttons stay.
      const map = L.map(el, { scrollWheelZoom: false, dragging: !L.Browser.mobile, minZoom: 5, maxZoom: MAP_CONFIG.publicMaxZoom });
      this.destroyRef.onDestroy(() => map.remove());
      map.fitBounds(MAP_CONFIG.indiaBounds);
      MAP_CONFIG.publicLayers.forEach((url, i) =>
        L.tileLayer(url, { attribution: i === 0 ? MAP_CONFIG.publicAttribution : undefined, maxZoom: MAP_CONFIG.publicMaxZoom }).addTo(map),
      );
      // its own class name replaces Leaflet's default white box around a div icon
      const pin = L.divIcon({ className: 'school-pin', html: PIN_SVG, iconSize: [28, 40], iconAnchor: [14, 40] });

      this.service
        .schoolMap()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (points) => {
            for (const p of points ?? []) {
              L.marker([p.latitude, p.longitude], { icon: pin, interactive: false, keyboard: false }).addTo(map);
            }
            this.shown.set(points?.length ?? 0);
          },
          error: () => undefined,
        });
    } catch {
      // the map is decoration: a failure leaves the empty box
    }
  }
}
