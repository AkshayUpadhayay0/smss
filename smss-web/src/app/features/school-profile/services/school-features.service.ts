import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';

export interface SchoolFeature {
  featureCode: string;
  featureName: string;
  /** The group on the card: Students, Fees, Academics... */
  area: string;
  /** What a school with no setting of its own gets. */
  isDefault: boolean;
  isOpen: boolean;
  /** The school has its own setting ("Use default" removes it). */
  hasOverride: boolean;
  /** UNLOCKED = no end date; TRIAL = open until `enabledUntil` (inclusive); LOCKED (an ended trial keeps its date). */
  state: 'UNLOCKED' | 'TRIAL' | 'LOCKED';
  enabledUntil: string | null;
}

export type SchoolFeatureBulkAction = 'UNLOCK_ALL' | 'LOCK_ALL' | 'TRIAL_ALL';

export interface SchoolFeatureChange {
  featureCode: string;
  unlocked: boolean;
  /** yyyy-MM-dd for a trial; null = no end date. */
  enabledUntil: string | null;
}

/** Super Admin only (Docs/feature-lock-design.md). Every call answers with the school's whole list. */
@Injectable({ providedIn: 'root' })
export class SchoolFeaturesService {
  private readonly api = inject(ApiService);

  list(schoolId: string): Observable<SchoolFeature[]> {
    return this.api.get<SchoolFeature[]>(this.url(schoolId));
  }

  change(schoolId: string, change: SchoolFeatureChange): Observable<SchoolFeature[]> {
    return this.api.put<SchoolFeature[]>(this.url(schoolId), change);
  }

  /** "Use default": removes the school's own setting. */
  reset(schoolId: string, featureCode: string): Observable<SchoolFeature[]> {
    return this.api.post<SchoolFeature[]>(`${this.url(schoolId)}/reset`, { featureCode });
  }

  changeAll(schoolId: string, action: SchoolFeatureBulkAction, enabledUntil: string | null): Observable<SchoolFeature[]> {
    return this.api.post<SchoolFeature[]>(`${this.url(schoolId)}/all`, { action, enabledUntil });
  }

  private url(schoolId: string): string {
    return `/api/superadmin/schools/${encodeURIComponent(schoolId)}/features`;
  }
}
