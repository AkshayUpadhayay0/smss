import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { LateFeeImpact, LateFeePreview, LateFeePreviewRequest, LateFeeRule, SaveLateFeeRuleRequest } from '../models/late-fee.model';

const BASE = '/api/LateFee';

/** The school comes from the token: no school id is ever sent. */
@Injectable({ providedIn: 'root' })
export class LateFeeService {
  private readonly api = inject(ApiService);

  /** The rule and the fee type flags. School Admin, Accountant and Principal may read it. */
  getRule(): Observable<LateFeeRule> {
    return this.api.get<LateFeeRule>(`${BASE}/rule`, undefined, { skipErrorToast: true });
  }

  /** School Admin only. Adds a version of the rule from request.effectiveFrom; older versions are kept. */
  saveRule(request: SaveLateFeeRuleRequest): Observable<LateFeeRule> {
    return this.api.put<LateFeeRule>(`${BASE}/rule`, request);
  }

  /** What saving this version would change for installments already overdue (saves nothing). */
  previewRule(request: SaveLateFeeRuleRequest): Observable<LateFeeImpact> {
    return this.api.post<LateFeeImpact>(`${BASE}/rule/preview`, request);
  }

  /** Only a version that has not taken effect yet. */
  deleteVersion(versionId: number): Observable<LateFeeRule> {
    return this.api.delete<LateFeeRule>(`${BASE}/rule/versions/${versionId}`);
  }

  /** What late fee a payment like this WOULD be charged (read-only). The payment screen shows it; the client never sends an amount. */
  preview(studentId: string, request: LateFeePreviewRequest): Observable<LateFeePreview> {
    return this.api.post<LateFeePreview>(`${BASE}/preview/${encodeURIComponent(studentId)}`, request, { skipErrorToast: true });
  }
}
