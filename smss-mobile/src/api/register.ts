import { api } from './index';

// "Register School": the public, signed-out endpoints the website uses. A right email code creates the school; the server decides.
export interface RegistrationRequest {
  schoolName: string;
  schoolCode: string;
  academicStartYear: number;
  schoolMobile: string | null;
  whatsAppNumber: string | null;
  whatsAppSameAsMobile: boolean;
  contactType: string;
  contactName: string;
  contactEmail: string;
  contactMobile: string;
  consent: boolean;
  /** The server's honeypot: a person never fills it. */
  website: string;
}
export interface CodeSent { requestToken: string; expiresInMinutes: number; resendAfterSeconds: number }
export interface Verified { schoolCreated: boolean; loginId?: string | null; temporaryPassword?: string | null; emailSent: boolean }

const BASE = '/api/public/school-registrations';
const post = <T>(path: string, body: unknown) => api.request<T>(path, { method: 'POST', body, auth: false });
export const submitRegistration = (body: RegistrationRequest) => post<CodeSent>(BASE, body);
export const verifyRegistration = (requestToken: string, code: string) => post<Verified>(`${BASE}/verify`, { requestToken, code });
export const resendRegistrationCode = (requestToken: string) => post<CodeSent>(`${BASE}/resend`, { requestToken });
