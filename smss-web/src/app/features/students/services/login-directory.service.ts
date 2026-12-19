import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';

export interface StudentLoginRow {
  studentId: string;
  studentName: string;
  className: string | null;
  sectionName: string | null;
  hasLogin: boolean;
  /** The login id (equals the student id) once a login exists. */
  loginId: string | null;
  /** True once the parent chose a password through the link. */
  passwordSet: boolean;
  isActive: boolean;
}

export interface GuardianLoginRow {
  guardianId: number;
  guardianName: string;
  relationship: string | null;
  mobileNumber: string | null;
  children: string[];
  hasLogin: boolean;
  loginId: string | null;
  passwordSet: boolean;
  isActive: boolean;
}

/**
 * Student Login and Guardian Login screens (School Admin only; the school comes from the token). Read-only: these logins have NO stored password,
 * the parent chooses it through a one-time link, so only the state is listed. Creating / resending / resetting use the existing endpoints.
 */
@Injectable({ providedIn: 'root' })
export class LoginDirectoryService {
  private readonly api = inject(ApiService);

  students(search: string, classId: string): Observable<StudentLoginRow[]> {
    const params: Record<string, string> = {};
    if (search.trim()) params['search'] = search.trim();
    if (classId) params['classId'] = classId;
    return this.api.get<StudentLoginRow[]>('/api/StudentLogins', params);
  }

  guardians(search: string): Observable<GuardianLoginRow[]> {
    const params: Record<string, string> = {};
    if (search.trim()) params['search'] = search.trim();
    return this.api.get<GuardianLoginRow[]>('/api/GuardianLogins', params);
  }
}

export type LoginState = 'No login' | 'Waiting for password' | 'Active' | 'Inactive';

/** One word for the state of a login: the same rule for students and guardians. */
export function loginState(r: { hasLogin: boolean; passwordSet: boolean; isActive: boolean }): LoginState {
  if (!r.hasLogin) return 'No login';
  if (!r.isActive) return 'Inactive';
  return r.passwordSet ? 'Active' : 'Waiting for password';
}

export function loginStateTone(v: unknown): 'gray' | 'yellow' | 'green' | 'red' {
  return v === 'Active' ? 'green' : v === 'Waiting for password' ? 'yellow' : v === 'Inactive' ? 'red' : 'gray';
}
