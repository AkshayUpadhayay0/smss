import { Injectable, inject, signal } from '@angular/core';
import { Observable, finalize, tap } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { SchoolRegistrationResponse } from '../../schools/models/school.model';
import { RegistrationDetail, RegistrationListResult, RegistrationQuery } from '../models/registration-request.model';

const BASE = '/api/superadmin/school-registrations';

/** The Super Admin's view of the self-service registration requests. Also holds the waiting count the sidebar badge shows. */
@Injectable({ providedIn: 'root' })
export class SchoolRegistrationRequestService {
  private readonly api = inject(ApiService);

  private readonly _pending = signal(0);
  readonly pending = this._pending.asReadonly();

  list(query: RegistrationQuery): Observable<RegistrationListResult> {
    const params: Record<string, string | number> = { page: query.page, pageSize: query.pageSize };
    if (query.status) params['status'] = query.status;
    if (query.search.trim()) params['search'] = query.search.trim();
    return this.api.get<RegistrationListResult>(BASE, params);
  }

  get(id: number): Observable<RegistrationDetail> {
    return this.api.get<RegistrationDetail>(`${BASE}/${id}`);
  }

  /**
   * Creates the school through the same service as Add School and answers with its one-time password.
   * `null` means an earlier, interrupted approval had already created the school.
   */
  approve(id: number): Observable<SchoolRegistrationResponse | null> {
    return this.api.post<SchoolRegistrationResponse | null>(`${BASE}/${id}/approve`).pipe(finalize(() => this.refreshSummary()));
  }

  /** The reason, if any, is emailed to the applicant as written. */
  reject(id: number, reason: string | null): Observable<{ emailSent: boolean }> {
    return this.api.post<{ emailSent: boolean }>(`${BASE}/${id}/reject`, { reason }).pipe(finalize(() => this.refreshSummary()));
  }

  /** Fire and forget (the sidebar badge). A failure leaves the previous number. */
  refreshSummary(): void {
    this.api
      .get<{ pending: number }>(`${BASE}/summary`, undefined, { skipErrorToast: true })
      .pipe(tap((s) => this._pending.set(s.pending)))
      .subscribe({ error: () => undefined });
  }
}
