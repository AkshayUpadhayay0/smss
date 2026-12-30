import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { ApiService } from '../../../core/services/api.service';
import { CreateSchoolRequest, SchoolBrand, SchoolStats, SchoolRegistrationResponse, SchoolsListModel, SchoolWelcomePreview, SchoolWelcomeResendResult, DeleteSchoolRequest, SchoolDeletionPreview, SchoolDeletionResult, UpdateMySchoolProfileRequest, UpdateSchoolRequest, WebsiteVisibility } from '../models/school.model';

const BASE = '/api/SchoolRegistration';

@Injectable({ providedIn: 'root' })
export class SchoolService {
  private readonly api = inject(ApiService);

  getSchools(): Observable<SchoolsListModel[]> {
    return this.api.get<SchoolsListModel[]>(`${BASE}/schools`);
  }

  getSchool(schoolId: string): Observable<SchoolsListModel> {
    return this.api.get<SchoolsListModel>(`${BASE}/schools/${encodeURIComponent(schoolId)}`);
  }

  register(request: CreateSchoolRequest): Observable<SchoolRegistrationResponse> {
    return this.api.post<SchoolRegistrationResponse>(`${BASE}/register`, request);
  }

  update(schoolId: string, request: UpdateSchoolRequest): Observable<SchoolsListModel> {
    return this.api.put<SchoolsListModel>(`${BASE}/schools/${encodeURIComponent(schoolId)}`, request);
  }

  // ── "My school" (School Admin): the server resolves the school from the token, so no id is ever sent ──
  /** The caller's own school's name + public logo path: readable by EVERY role of the school (the school comes from the token). */
  getMyBrand(): Observable<SchoolBrand> {
    return this.api.get<SchoolBrand>(`${BASE}/me/brand`, undefined, { skipErrorToast: true });
  }

  getMySchool(): Observable<SchoolsListModel> {
    return this.api.get<SchoolsListModel>(`${BASE}/me`);
  }

  /** Head counts for the profile header (any signed-in role of the school). */
  getMyStats(academicYearId?: number): Observable<SchoolStats> {
    return this.api.get<SchoolStats>(`${BASE}/me/stats`, academicYearId === undefined ? undefined : { academicYearId });
  }

  /** Super Admin: the same counts for any school. */
  getSchoolStats(schoolId: string): Observable<SchoolStats> {
    return this.api.get<SchoolStats>(`${BASE}/schools/${encodeURIComponent(schoolId)}/stats`);
  }

  updateMySchool(request: UpdateMySchoolProfileRequest): Observable<SchoolsListModel> {
    return this.api.put<SchoolsListModel>(`${BASE}/me`, request);
  }

  uploadMyLogo(file: File): Observable<SchoolsListModel> {
    return this.api.upload<SchoolsListModel>(`${BASE}/me/logo`, file, 'file', { skipErrorToast: true });
  }

  removeMyLogo(): Observable<SchoolsListModel> {
    return this.api.post<SchoolsListModel>(`${BASE}/me/logo/remove`, {}, { skipErrorToast: true });
  }

  /** Flips Active/Inactive. This is the only way a school's status changes (permanent removal is deleteSchool, for an Inactive school only). */
  toggleStatus(schoolId: string): Observable<SchoolsListModel> {
    return this.api.post<SchoolsListModel>(`${BASE}/schools/${encodeURIComponent(schoolId)}/toggle-status`);
  }

  /** Super Admin: show or hide the school on the public website map (a POST, not a PATCH; the school id travels in the route only). */
  setWebsiteVisibility(schoolId: string, show: boolean): Observable<WebsiteVisibility> {
    return this.api.post<WebsiteVisibility>(`/api/superadmin/schools/${encodeURIComponent(schoolId)}/website-visibility`, { show });
  }

  /** Super Admin: where "Resend welcome" would go (masked) and how many resends are left. The dialog shows its own errors, so no global toast. */
  getWelcomePreview(schoolId: string): Observable<SchoolWelcomePreview> {
    return this.api.get<SchoolWelcomePreview>(`/api/Schools/${encodeURIComponent(schoolId)}/resend-welcome`, undefined, { skipErrorToast: true });
  }

  /** Super Admin: a new temporary password by email and the WhatsApp welcome again. A POST with no body: the server reads the school, its admin login and its contacts itself. */
  resendWelcome(schoolId: string): Observable<SchoolWelcomeResendResult> {
    return this.api.post<SchoolWelcomeResendResult>(`/api/Schools/${encodeURIComponent(schoolId)}/resend-welcome`, {}, { skipErrorToast: true });
  }

  /** Super Admin: what a permanent delete would remove. The dialog shows its own errors, so no global toast. */
  getDeletionPreview(schoolId: string): Observable<SchoolDeletionPreview> {
    return this.api.get<SchoolDeletionPreview>(`/api/superadmin/schools/${encodeURIComponent(schoolId)}/deletion-preview`, undefined, { skipErrorToast: true });
  }

  /** Super Admin: PERMANENTLY deletes an Inactive school and all its data. There is no undo. */
  deleteSchool(schoolId: string, request: DeleteSchoolRequest): Observable<SchoolDeletionResult> {
    return this.api.post<SchoolDeletionResult>(`/api/superadmin/schools/${encodeURIComponent(schoolId)}/delete`, request, { skipErrorToast: true });
  }

  /** Callers handle failure themselves (the school itself is already saved), so no global toast. */
  uploadLogo(schoolId: string, file: File): Observable<SchoolsListModel> {
    return this.api.upload<SchoolsListModel>(`${BASE}/schools/${encodeURIComponent(schoolId)}/logo`, file, 'file', { skipErrorToast: true });
  }

  removeLogo(schoolId: string): Observable<SchoolsListModel> {
    return this.api.post<SchoolsListModel>(`${BASE}/schools/${encodeURIComponent(schoolId)}/logo/remove`, {}, { skipErrorToast: true });
  }

  /** API returns a relative path (/uploads/…); make it absolute for <img src>. */
  toLogoUrl(relativeUrl?: string | null): string | null {
    if (!relativeUrl) return null;
    return /^https?:\/\//i.test(relativeUrl) ? relativeUrl : `${environment.apiUrl}${relativeUrl}`;
  }
}
