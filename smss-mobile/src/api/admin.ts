import { api } from './index';

// Typed endpoint module for the SCHOOL ADMIN screens. The school always comes from the token: nothing here sends a school id.

export interface AdminEmployees {
  total: number;
  teachers: number;
  accountants: number;
  admissionStaff: number;
  drivers: number;
  other: number;
}

/** GET /api/Dashboard/school-admin. Numbers only; the server counts everything. "Today" and "this month" are India dates. */
export interface SchoolAdminDashboard {
  today: string;
  monthStart: string;
  monthEnd: string;
  session: { academicYearId: number; name: string; startDate: string; endDate: string } | null;
  totalStudents: number;
  studentsPaidThisMonth: number;
  studentsNotPaidThisMonth: number;
  feeCollectedThisMonth: number;
  feeOutstandingThisMonth: number;
  incomeThisMonth: number;
  incomeThisSession: number | null;
  /** false = the expense figures could not be read: show "Unavailable", never 0. */
  expensesSetUp: boolean;
  /** The school has Finance locked: the expense, salary and net figures are not sent (absent on an older server). */
  financeLocked?: boolean;
  expensesThisMonth: number | null;
  expensesThisSession: number | null;
  /** Salary totals and the month's net; null when expensesSetUp is false. */
  money?: { salaryThisMonth: number; salaryThisSession: number | null; moneyInThisMonth: number; netThisMonth: number } | null;
  attendanceMarkedToday: number;
  attendancePresentToday: number;
  newAdmissionsThisSession: number | null;
  employees: AdminEmployees;
  /** 0 = the school has no transport data: the card is hidden. */
  activeVehicles: number;
  /** false = no fee item was ever assigned in the year: the fee figures are not real zeros (absent on an older server). */
  hasFeeSetup?: boolean;
  /** true = today is outside the year, so "this month" was moved into it; monthNote says so. */
  monthClamped?: boolean;
  monthNote?: string | null;
  /** The year-wide unpaid balance; null = no fee setup or it could not be read. */
  feeOutstandingYear?: number | null;
  /** Applications still open; null = it could not be read. */
  pendingAdmissions?: number | null;
}

export const getSchoolAdminDashboard = () => api.request<SchoolAdminDashboard>('/api/Dashboard/school-admin');

export interface WhatsAppUsage {
  /** false = sending is switched off on the server: new messages add nothing to the counts. */
  sendingEnabled: boolean;
  thisMonth: { sent: number; delivered: number; read: number; failed: number };
}

export const getWhatsAppUsage = () => api.request<WhatsAppUsage>('/api/Dashboard/school-admin/whatsapp-usage');

/** The fields PUT /api/SchoolRegistration/me accepts. It REPLACES the record, so every one of them must be sent back. */
export interface SchoolProfileRequest {
  schoolName: string;
  schoolShortName: string | null;
  schoolTypeId: number | null;
  schoolLevelId: number | null;
  boardTypeId: number | null;
  schoolEstablishYear: number | null;
  schoolGstin: string | null;
  schoolPan: string | null;
  affiliationNumber: string | null;
  udiseCode: string | null;
  boardSchoolCode: string | null;
  countryId: number | null;
  stateId: number | null;
  districtId: number | null;
  cityId: number | null;
  addressLine1: string | null;
  addressLine2: string | null;
  pincode: string | null;
  email: string | null;
  mobileNumber: string | null;
  website: string | null;
  whatsAppNumber: string | null;
  whatsAppSameAsMobile: boolean;
}

export interface SchoolProfile extends Omit<SchoolProfileRequest, 'whatsAppSameAsMobile'> {
  schoolCode: string;
  contacts: { contactName: string; isPrimary: boolean }[];
}

export const getMySchool = () => api.request<SchoolProfile>('/api/SchoolRegistration/me');
export const updateMySchool = (body: SchoolProfileRequest) => api.request<unknown>('/api/SchoolRegistration/me', { method: 'PUT', body });
