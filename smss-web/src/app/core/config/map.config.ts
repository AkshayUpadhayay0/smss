/**
 * Map settings for the live transport map and the school map on the public home page: the ONLY place the tile providers are named. To change provider edit this file (a paid or self-hosted
 * raster provider, e.g. `https://api.example.com/tiles/{z}/{x}/{y}.png?key=...`), keep the attribution text the new provider requires.
 *
 * OpenStreetMap's public tile server (tile.openstreetmap.org) is free but best-effort (https://operations.osmfoundation.org/policies/tiles/):
 *  - the attribution must stay visible on the map (Leaflet's attribution control shows it);
 *  - web pages must send a valid Referer (the browser does; do not set a Referrer-Policy that strips it);
 *  - honour the tile cache headers (the browser does); no bulk download, no prefetching, no offline use;
 *  - access may be withdrawn at any time, so use a hosted or self-hosted provider before a real production launch.
 * If a Content-Security-Policy is ever added at hosting time, allow `img-src` for the tile host and `connect-src` for the API.
 */
export const MAP_CONFIG = {
  tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  maxZoom: 19,
  /** Shown until the first driver reports a position (roughly the middle of India). */
  defaultCenter: [22.5, 79.0] as [number, number],
  defaultZoom: 5,
  /** Zoom used when a driver is picked from the list. */
  focusZoom: 16,
  /** The live board is fetched this often while the tab is visible. */
  pollSeconds: 20,
  /** The public home page map opens on the whole of India and does not zoom closer than this (its markers are only accurate to about 100 m). */
  indiaBounds: [[7, 68], [35.5, 97.5]] as [[number, number], [number, number]],
  publicMaxZoom: 11,
  /**
   * The public home page map is a HYBRID: Esri satellite pictures with roads and place names drawn over them, bottom layer first. Esri uses {z}/{y}/{x}.
   * No API key is used. Esri's terms for keyless use of these services on a commercial site are not clear: before a real launch, confirm them or
   * move to a keyed Esri basemap (a free developer account) restricted to the website's domain.
   */
  publicLayers: [
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  ],
  /** The credit Esri and its data suppliers require; it must stay visible on the map. */
  publicAttribution:
    'Powered by <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> | Esri, Vantor, Earthstar Geographics, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS User Community',
} as const;
