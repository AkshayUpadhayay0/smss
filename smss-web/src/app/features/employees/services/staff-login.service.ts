import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';

export interface StaffLogin {
  loginId: string;
  displayName: string;
  roles: string[];
  isActive: boolean;
  /** Still on the temporary password (has not set their own). */
  onTemporaryPassword: boolean;
  /** The temporary password can be shown (stored, and not yet changed). */
  canViewPassword: boolean;
}

export interface StaffLoginPassword {
  loginId: string;
  password: string;
}

/** Staff Login screen: School Admin only; the school comes from the token. */
@Injectable({ providedIn: 'root' })
export class StaffLoginService {
  private readonly api = inject(ApiService);

  list(search: string, roleId: string): Observable<StaffLogin[]> {
    const params: Record<string, string> = {};
    if (search.trim()) params['search'] = search.trim();
    if (roleId) params['roleId'] = roleId;
    return this.api.get<StaffLogin[]>('/api/StaffLogins', params);
  }

  /** The temporary password, fetched only when the admin asks to see it (never listed, never cached by the page). */
  password(loginId: string): Observable<StaffLoginPassword> {
    return this.api.get<StaffLoginPassword>(`/api/StaffLogins/${encodeURIComponent(loginId)}/password`);
  }
}
