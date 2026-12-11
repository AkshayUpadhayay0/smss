import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';

/** One marker of the public map: the API sends a position and nothing else. */
export interface SchoolMapPoint {
  latitude: number;
  longitude: number;
}

/** The anonymous reads of the public home page. The page works without them, so no error is ever shown. */
@Injectable({ providedIn: 'root' })
export class PublicSiteService {
  private readonly api = inject(ApiService);

  /** The free trial's length in days, from the pricing setting; null when there is none. */
  trialDays(): Observable<number | null> {
    return this.api.get<{ trialDays: number | null }>('/api/public/site-settings', undefined, { skipErrorToast: true }).pipe(map((s) => (s?.trialDays && s.trialDays > 0 ? s.trialDays : null)));
  }

  schoolMap(): Observable<SchoolMapPoint[]> {
    return this.api.get<SchoolMapPoint[]>('/api/public/school-map', undefined, { skipErrorToast: true });
  }
}
