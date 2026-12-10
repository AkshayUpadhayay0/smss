import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';

export interface SchoolFeature {
  featureCode: string;
  featureName: string;
  isDefault: boolean;
  isOpen: boolean;
  /** DEFAULT = open to every school; UNLOCKED = for good; TRIAL = until `enabledUntil` (inclusive); LOCKED (an ended trial keeps its date). */
  state: 'DEFAULT' | 'UNLOCKED' | 'TRIAL' | 'LOCKED';
  enabledUntil: string | null;
}

export interface SchoolFeatureChange {
  featureCode: string;
  unlocked: boolean;
  /** yyyy-MM-dd for a trial; null = no end date. */
  enabledUntil: string | null;
}

/** Super Admin only (Docs/feature-lock-design.md). Both calls answer with the school's whole list. */
@Injectable({ providedIn: 'root' })
export class SchoolFeaturesService {
  private readonly api = inject(ApiService);

  list(schoolId: string): Observable<SchoolFeature[]> {
    return this.api.get<SchoolFeature[]>(this.url(schoolId));
  }

  change(schoolId: string, change: SchoolFeatureChange): Observable<SchoolFeature[]> {
    return this.api.put<SchoolFeature[]>(this.url(schoolId), change);
  }

  private url(schoolId: string): string {
    return `/api/superadmin/schools/${encodeURIComponent(schoolId)}/features`;
  }
}
