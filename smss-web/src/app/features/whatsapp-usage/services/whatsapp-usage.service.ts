import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { WhatsAppUsage } from '../models/whatsapp-usage.model';

/** Both cards show their own error with a retry, so the page's error toast is switched off. */
@Injectable({ providedIn: 'root' })
export class WhatsAppUsageService {
  private readonly api = inject(ApiService);

  /** School Admin only: the server takes the school from the token. */
  mine(): Observable<WhatsAppUsage> {
    return this.api.get<WhatsAppUsage>('/api/Dashboard/school-admin/whatsapp-usage', undefined, { skipErrorToast: true });
  }

  /** Super Admin only. */
  forSchool(schoolId: string): Observable<WhatsAppUsage> {
    return this.api.get<WhatsAppUsage>(`/api/Schools/${encodeURIComponent(schoolId)}/whatsapp-usage`, undefined, { skipErrorToast: true });
  }
}
