import { InjectionToken } from '@angular/core';
import type * as Leaflet from 'leaflet';

export type LeafletLib = typeof Leaflet;

/** Leaflet touches `window` when it is imported, so it is loaded in the browser only, on demand. Tests provide a stand-in through this token. */
export const LEAFLET_LOADER = new InjectionToken<() => Promise<LeafletLib>>('LEAFLET_LOADER', {
  providedIn: 'root',
  factory: () => async () => {
    const mod = (await import('leaflet')) as unknown as { default?: LeafletLib } & LeafletLib;
    return mod.default ?? mod;
  },
});
