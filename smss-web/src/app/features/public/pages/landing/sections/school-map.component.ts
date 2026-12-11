import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAP_CONFIG } from '../../../../../core/config/map.config';
import { LEAFLET_LOADER } from '../../../../../core/utils/leaflet-loader';
import { PublicSiteService } from '../../../services/public-site.service';

/**
 * The home page's map of India with one red marker per school that agreed to appear: no names, no popups, nothing to click.
 * Browser only, and only when the section comes near the screen, so a visitor who never scrolls there asks the tile server for nothing
 * (OpenStreetMap tile usage policy, see map.config.ts). If anything fails the map stays empty; the rest of the page is untouched.
 */
@Component({
  selector: 'app-school-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="map" #map role="region" aria-label="Map of India with a marker for each school that agreed to appear"></div>
    @if (shown() > 0) {
      <p class="caption">Each red marker is a school that agreed to appear here.</p>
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
      const map = L.map(el, { scrollWheelZoom: false, dragging: !L.Browser.mobile, minZoom: 3, maxZoom: MAP_CONFIG.publicMaxZoom });
      this.destroyRef.onDestroy(() => map.remove());
      map.fitBounds(MAP_CONFIG.indiaBounds);
      L.tileLayer(MAP_CONFIG.tileUrl, { attribution: MAP_CONFIG.attribution, maxZoom: MAP_CONFIG.publicMaxZoom }).addTo(map);

      this.service
        .schoolMap()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (points) => {
            for (const p of points ?? []) {
              L.circleMarker([p.latitude, p.longitude], { radius: 7, color: '#ffffff', weight: 2, fillColor: '#dc2626', fillOpacity: 1, interactive: false }).addTo(map);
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
