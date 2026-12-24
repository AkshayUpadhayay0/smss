import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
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

  schoolMap(): Observable<SchoolMapPoint[]> {
    return this.api.get<SchoolMapPoint[]>('/api/public/school-map', undefined, { skipErrorToast: true });
  }
}
