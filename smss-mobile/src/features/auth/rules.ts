import type { RegistrationRequest } from '../../api/register';
import type { IconName } from '../../components/Icon';

/**
 * The tiles of "Who is logging in?". The choice only changes the sign-in page's title, colour and field label: there is ONE login call and
 * the account's own roles decide what opens (src/auth/roles.ts), whatever was tapped. These keys are not role names.
 */
export type Who = 'student' | 'teacher' | 'driver' | 'admission' | 'admin';
export interface WhoTile { key: Who; title: string; subtitle: string; icon: IconName; color: string; gradient: string; idLabel: string }
const tile = (key: Who, title: string, subtitle: string, icon: IconName, dark: string, color: string, idLabel: string): WhoTile => ({
  key, title, subtitle, icon, color, idLabel, gradient: `linear-gradient(150deg, ${dark}, ${color})`,
});
export const WHO: WhoTile[] = [
  tile('student', 'Student or Guardian', 'Marks, fees, bus and notices', 'users', '#4C1D95', '#6D28D9', 'Student ID'),
  tile('teacher', 'Class Teacher', 'Attendance, homework, results', 'book-open', '#064E3B', '#047857', 'Employee ID'),
  tile('driver', 'Driver', 'Route, pickups and trip status', 'truck', '#78350F', '#B45309', 'Employee ID'),
  tile('admission', 'Admission Department', 'Enquiries and new admissions', 'user-plus', '#831843', '#BE185D', 'Employee ID'),
  tile('admin', 'School Admin', 'Staff, classes and settings', 'settings', '#1E3A8A', '#1D4ED8', 'Login ID'),
];
export const whoOf = (key: unknown): WhoTile | null => WHO.find((w) => w.key === key) ?? null;

// ---- Register School. The same checks as the website and the server (RegistrationRequestRules); the server is the authority.
export const CONTACT_TYPES = ['School Owner', 'Principal', 'Accountant', 'Admin Staff'];
const MOBILE = /^[6-9][0-9]{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The academic years offered: last, this and next (April to March). The visitor is signed out, so "today" is the phone's. */
export function startYears(today: Date): { value: number; label: string }[] {
  const now = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1;
  return [-1, 0, 1].map((o) => ({ value: now + o, label: `${now + o}-${String((now + o + 1) % 100).padStart(2, '0')} (April to March)` }));
}

export interface RegisterForm {
  schoolName: string;
  schoolCode: string;
  academicStartYear: number;
  schoolMobile: string;
  whatsAppNumber: string;
  whatsAppSameAsMobile: boolean;
  contactType: string;
  contactName: string;
  contactEmail: string;
  contactMobile: string;
  consent: boolean;
}
export const emptyForm = (today: Date): RegisterForm => ({
  schoolName: '', schoolCode: '', academicStartYear: startYears(today)[1].value, schoolMobile: '', whatsAppNumber: '', whatsAppSameAsMobile: false,
  contactType: '', contactName: '', contactEmail: '', contactMobile: '', consent: false,
});

export type RegisterErrors = Partial<Record<keyof RegisterForm, string>>;
export function registerErrors(f: RegisterForm): RegisterErrors {
  const e: RegisterErrors = {};
  if (!f.schoolName.trim()) e.schoolName = "The school's name is required.";
  if (!/^[0-9]{11}$/.test(f.schoolCode.trim())) e.schoolCode = 'UDISE code must be exactly 11 digits.';
  const mobile = f.schoolMobile.trim();
  if (mobile && !MOBILE.test(mobile)) e.schoolMobile = 'Enter a valid 10-digit mobile number.';
  else if (f.whatsAppSameAsMobile && !mobile) e.schoolMobile = 'Enter the school mobile number, or switch off "Same as mobile number".';
  const whatsApp = f.whatsAppNumber.trim();
  if (!f.whatsAppSameAsMobile && whatsApp && !MOBILE.test(whatsApp)) e.whatsAppNumber = 'Enter a valid 10-digit WhatsApp number.';
  if (!CONTACT_TYPES.includes(f.contactType)) e.contactType = "Choose the contact's role.";
  if (!f.contactName.trim()) e.contactName = "The contact's name is required.";
  if (!EMAIL.test(f.contactEmail.trim())) e.contactEmail = 'Enter a valid email address.';
  if (!MOBILE.test(f.contactMobile.trim())) e.contactMobile = 'Enter a valid 10-digit mobile number.';
  if (!f.consent) e.consent = 'Please accept the privacy policy to continue.';
  return e;
}
export const toRegistration = (f: RegisterForm): RegistrationRequest => ({
  schoolName: f.schoolName.trim(),
  schoolCode: f.schoolCode.trim(),
  academicStartYear: f.academicStartYear,
  schoolMobile: f.schoolMobile.trim() || null,
  whatsAppNumber: f.whatsAppSameAsMobile ? null : f.whatsAppNumber.trim() || null,
  whatsAppSameAsMobile: f.whatsAppSameAsMobile,
  contactType: f.contactType,
  contactName: f.contactName.trim(),
  contactEmail: f.contactEmail.trim(),
  contactMobile: f.contactMobile.trim(),
  consent: f.consent,
  website: '',
});

/** The server's field -> message answer to a bad form, if that is what came back. */
export function serverErrors(data: unknown): RegisterErrors {
  if (!data || typeof data !== 'object') return {};
  return Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === 'string')) as RegisterErrors;
}
