/** Body of POST /api/public/school-registrations. The API validates the same rules again (RegistrationRequestRules). */
export interface CreateSchoolRegistrationRequest {
  schoolName: string;
  /** The 11-digit UDISE code. */
  schoolCode: string;
  academicStartYear: number;
  /** Needed only when the WhatsApp number is "same as mobile number". */
  schoolMobile: string | null;
  whatsAppNumber: string | null;
  whatsAppSameAsMobile: boolean;
  contactType: string;
  contactName: string;
  contactEmail: string;
  contactMobile: string;
  consent: boolean;
  /** Honeypot: people never see it. */
  website: string;
}

/** The answer to a right code. The login details come only from the call that created the school. */
export interface RegistrationVerified {
  /** False: the request waits for review. */
  schoolCreated: boolean;
  loginId: string | null;
  temporaryPassword: string | null;
  emailSent: boolean;
}

export interface RegistrationCodeSent {
  /** The key to this one request, for verify and resend. It is not a sign-in. */
  requestToken: string;
  expiresInMinutes: number;
  resendAfterSeconds: number;
}
