import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../core/models/api-response.model';
import { ApiService } from '../../../core/services/api.service';
import { CreateSchoolRegistrationRequest, RegistrationCodeSent, RegistrationVerified } from '../models/school-registration.model';

const BASE = '/api/public/school-registrations';

export const GENERIC_REGISTRATION_ERROR = 'Sorry, we could not do that right now. Please try again in a little while.';

export interface RegistrationFailure {
  message: string;
  /** Field name (as in the request) -> message, from a 400 answer to the form. */
  fields: Record<string, string>;
}

/** The anonymous "Register free" calls. The page shows its own errors, so the global error toast is skipped. */
@Injectable({ providedIn: 'root' })
export class PublicRegistrationService {
  private readonly api = inject(ApiService);

  submit(request: CreateSchoolRegistrationRequest): Observable<RegistrationCodeSent> {
    return this.api.post<RegistrationCodeSent>(BASE, request, { skipErrorToast: true });
  }

  verify(requestToken: string, code: string): Observable<RegistrationVerified> {
    return this.api.post<RegistrationVerified>(`${BASE}/verify`, { requestToken, code }, { skipErrorToast: true });
  }

  resend(requestToken: string): Observable<RegistrationCodeSent> {
    return this.api.post<RegistrationCodeSent>(`${BASE}/resend`, { requestToken }, { skipErrorToast: true });
  }

  /**
   * The answers these endpoints give for 400, 409, 429 and 503 are written for the visitor, so they are shown as they are.
   * Anything else (no network, a server error) gets the generic sentence.
   */
  toFailure(error: unknown): RegistrationFailure {
    const failure: RegistrationFailure = { message: GENERIC_REGISTRATION_ERROR, fields: {} };
    if (!(error instanceof HttpErrorResponse) || ![400, 409, 429, 503].includes(error.status)) return failure;
    const body = error.error as Partial<ApiResponse<Record<string, unknown>>> | null;
    if (!body || typeof body !== 'object') return failure;
    if (typeof body.message === 'string' && body.message) failure.message = body.message;
    if (body.data && typeof body.data === 'object') {
      failure.fields = Object.fromEntries(Object.entries(body.data).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
    }
    return failure;
  }
}
