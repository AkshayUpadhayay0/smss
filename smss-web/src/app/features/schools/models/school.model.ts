// Mirrors the C# DTOs verbatim (property names are case-sensitive on the wire).
// Optional fields are `| null` because the server serialises absent values as null and
// blank form fields are sent as null (server [EmailAddress]/[Url] validators reject "").

export interface SchoolContact {
  contactId?: number | null;
  contactType: string; // "School Owner" | "Principal" | "Accountant" | "Admin Staff"
  contactName: string;
  designation?: string | null;
  email?: string | null;
  mobileNumber?: string | null;
  alternateMobileNumber?: string | null;
  isPrimary: boolean;
  statusId?: number | null;
}

/** What every role of a school may read of it (GET SchoolRegistration/me/brand): the name and the public logo path. */
export interface SchoolBrand {
  schoolName: string;
  logoUrl?: string | null;
}

// schoolStatusId and logoUrl are deliberately NOT here — server-controlled, never sent on create/update.
export interface SchoolBase {
  schoolName: string;
  schoolShortName?: string | null;
  schoolTypeId?: number | null;
  schoolLevelId?: number | null;
  boardTypeId?: number | null;
  schoolEstablishYear?: number | null;
  schoolGstin?: string | null;
  schoolPan?: string | null;
  affiliationNumber?: string | null;
  udiseCode?: string | null;
  boardSchoolCode?: string | null;
  countryId?: number | null;
  stateId?: number | null;
  districtId?: number | null;
  cityId?: number | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  pincode?: string | null;
  email?: string | null;
  mobileNumber?: string | null;
  website?: string | null;
  /** The school's WhatsApp number as typed (10 digits or with the country code); null when "same as mobile number" is ticked. Mandatory on register and edit. */
  whatsAppNumber?: string | null;
  whatsAppSameAsMobile?: boolean;
}

/** The school's map position. Super Admin only: a School Admin's own-school request has no such members. Both set or both empty. */
export interface SchoolLocation {
  latitude?: number | null;
  longitude?: number | null;
}

export interface CreateSchoolRequest extends SchoolBase, SchoolLocation {
  schoolCode: string; // required on create only, immutable after
  contacts: SchoolContact[];
  /** The school's current academic year; created with the school in one transaction. */
  currentAcademicYear: CurrentAcademicYearRequest;
}

export interface UpdateSchoolRequest extends SchoolBase, SchoolLocation {
  contacts: SchoolContact[]; // no schoolCode field
}

/** Head counts of Active records, shown on the School Profile header. */
export interface SchoolStats {
  academicYearName?: string | null;
  totalStudents: number;
  totalEmployees: number;
  totalClasses: number;
  totalSections: number;
}

/** A School Admin editing their own school: no subscription, status, code, logo or contacts. */
export type UpdateMySchoolProfileRequest = SchoolBase;   // no latitude/longitude: only the Super Admin sets the map position

export interface SchoolsListModel extends SchoolBase, SchoolLocation {
  schoolId: string; // e.g. "sch2026001"
  schoolCode: string;
  schoolStatusId?: number | null; // read-only, changed only via toggle-status
  logoUrl?: string | null; // relative path, prepend environment.apiUrl
  /** Super Admin opt-in for the public website map (changed only via website-visibility). */
  showOnWebsite?: boolean;
  createdAt: string;
  updatedAt: string;
  contacts: SchoolContact[];
}

/** Answer of POST /api/superadmin/schools/{id}/website-visibility. */
export interface WebsiteVisibility {
  schoolId: string;
  showOnWebsite: boolean;
}

/** The school's first, current academic year, asked at registration. The server names it ("2026-27"); the client never sends a name. */
export interface CurrentAcademicYearRequest {
  startYear: number;
  startDate: string | null; // yyyy-MM-dd, default 1 April of the start year
  endDate: string | null; // yyyy-MM-dd, default 31 March of the next year
}

/** One channel of a resent welcome. WhatsApp: QUEUED / SKIPPED / FAILED. Email: SENT / SKIPPED / FAILED. `code` says why (NO_NUMBER, NO_EMAIL, EMAIL_FAILED, QUEUE_FAILED). */
export interface WelcomeChannelResult {
  status: 'QUEUED' | 'SENT' | 'SKIPPED' | 'FAILED';
  code?: string | null;
}

/** The answer to "Resend welcome". It never holds a password: that goes only to the school's email. */
export interface SchoolWelcomeResendResult {
  schoolId: string;
  whatsApp: WelcomeChannelResult;
  email: WelcomeChannelResult;
  resendsLeftIn24Hours: number;
}

/** What a permanent delete would remove, or why the server refuses it. */
export interface SchoolDeletionPreview {
  schoolId: string;
  schoolCode: string | null;
  schoolName: string | null;
  canDelete: boolean;
  blockers: string[];
  students: number;
  employees: number;
  logins: number;
  feePayments: number;
  totalRows: number;
}

export interface DeleteSchoolRequest {
  schoolCode: string;
  password: string;
  reason: string;
}

export interface SchoolDeletionResult {
  schoolId: string;
  schoolName: string | null;
  rowsDeleted: number;
  filesRemoved: boolean;
}

/** Where a resent welcome would go, already masked by the server (the dialog never sees a full address or number). */
export interface SchoolWelcomePreview {
  schoolId: string;
  schoolName: string;
  maskedEmail?: string | null;
  maskedWhatsApp?: string | null;
  resendsLeftIn24Hours: number;
  maxResendsPer24Hours: number;
}

export interface SchoolRegistrationResponse {
  school: SchoolsListModel;
  /** The login id (org user id) the school signs in with — same value as the school id. */
  loginId: string;
  temporaryPassword: string; // shown once, never fetchable again
  emailSent: boolean;
  emailSentTo?: string | null;
  /** The academic year created with the school (always current), named by the server. */
  academicYearName?: string | null;
  /** Things worth knowing that did not stop the registration (for example: today is not inside the year). */
  warnings?: string[];
}

export const CONTACT_TYPES = ['School Owner', 'Principal', 'Accountant', 'Admin Staff'] as const;
