import { api } from './index';
import type { PickedFile } from './teacher';

// Students, admissions and staff, on the same endpoints smss-web uses.
// A few of them carry the school id in their address. It is always the signed-in user's own id (session), never a choice; the server answers 403 to any other.

const enc = encodeURIComponent;
const post = <T>(path: string, body?: unknown) => api.request<T>(path, { method: 'POST', body });
const put = <T>(path: string, body: unknown) => api.request<T>(path, { method: 'PUT', body });

export function upload<T>(path: string, file: PickedFile, fields: Record<string, string> = {}) {
  const form = new FormData();
  form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return api.request<T>(path, { method: 'POST', formData: form });
}

// ---- lookups
export interface SchoolClass { classId: number; className: string; statusName?: string | null }
export interface ClassSection { sectionId: number; classId: number; className: string; sectionName: string; statusName?: string | null }
export interface AdmissionType { admissionTypeId: number; typeName: string; typeCode: string }
export interface DocumentType { documentTypeId: number; documentName: string; appliesTo: string; isRequired: boolean; isActive: boolean }
export interface Concession { concessionId: number; concessionName: string; concessionCode: string; concessionType: 'PERCENTAGE' | 'FIXED'; value: number; applicableFeeTypeName?: string | null; isActive: boolean }
export const getClasses = (academicYearId?: number) => api.request<SchoolClass[]>('/api/Classes', { query: { academicYearId } });
export const getClassSections = (academicYearId?: number) => api.request<ClassSection[]>('/api/Sections', { query: { academicYearId } });
export const getAdmissionTypes = () => api.request<AdmissionType[]>('/api/AdmissionTypes');
export const getDocumentTypes = () => api.request<DocumentType[]>('/api/DocumentType');
export const getConcessions = () => api.request<Concession[]>('/api/FeeConcession');
export const getMaster = <T>(path: string) => api.request<T[]>(`/api/MasterData/${path}`);

// ---- students
export interface StudentListItem { studentId: string; admissionNumber: string; fullName: string; rollNumber?: string | null; statusName: string; feeStatus: string }
export interface GuardianSummary { guardianId: number; fullName: string; relationship: string; mobileNumber: string; email?: string | null; isPrimary: boolean }
export interface StudentProfile {
  studentId: string;
  admissionNumber: string;
  fullName: string;
  dateOfBirth: string;
  genderName?: string | null;
  bloodGroupName?: string | null;
  studentCategoryName?: string | null;
  admissionTypeName?: string | null;
  admissionDate: string;
  email?: string | null;
  mobileNumber?: string | null;
  statusName: string;
  aadharNumberMasked?: string | null;
  profilePhotoUrl?: string | null;
  loginId?: string | null;
  className?: string | null;
  sectionName?: string | null;
  rollNumber?: string | null;
  academicYearName?: string | null;
  siblings?: { studentId: string; studentName: string; className?: string | null; sectionName?: string | null }[];
  guardians: GuardianSummary[];
  enrollments?: { enrollmentId: number; academicYearName: string; className: string; sectionName: string; rollNumber?: string | null; statusName: string }[];
}
export const getSectionStudents = (schoolId: string, academicYearId: number, classSectionId: number, feeStatus?: string) =>
  api.request<StudentListItem[]>(`/api/Student/${enc(schoolId)}`, { query: { academicYearId, classSectionId, feeStatus } });
export const getStudent = (schoolId: string, studentId: string) => api.request<StudentProfile>(`/api/Student/${enc(schoolId)}/${enc(studentId)}`);
const studentPath = (schoolId: string, studentId: string) => `/api/Student/${enc(schoolId)}/${enc(studentId)}`;
export const uploadStudentPhoto = (schoolId: string, studentId: string, file: PickedFile) => upload<unknown>(`${studentPath(schoolId, studentId)}/photo`, file);
export const removeStudentPhoto = (schoolId: string, studentId: string) => post<unknown>(`${studentPath(schoolId, studentId)}/photo/remove`, {});
export interface StudentLoginResult { orgUserId: string; linkSent: boolean; message?: string | null }
export const createStudentLogin = (schoolId: string, studentId: string) => post<StudentLoginResult>(`${studentPath(schoolId, studentId)}/create-login`, {});
export const resendStudentLink = (schoolId: string, studentId: string) => post<StudentLoginResult>(`${studentPath(schoolId, studentId)}/resend-login-link`, {});

// ---- student documents
export interface RequiredDocument { documentTypeId: number; documentTypeName: string; status: 'PENDING' | 'SUBMITTED' | 'WAIVED' }
export interface StudentDocument { studentDocumentId: number; documentTypeName: string; status: string; fileName: string | null; waiverReason: string | null; voided: boolean }
export interface StudentDocuments { required: RequiredDocument[]; documents: StudentDocument[]; canManage: boolean }
export interface PendingDocuments { totalStudents: number; students: { studentId: string; fullName: string; admissionNumber: string; className: string | null; sectionName: string | null; missing: string[] }[] }
export const getStudentDocuments = (studentId: string) => api.request<StudentDocuments>(`/api/StudentDocuments/${enc(studentId)}`);
export const uploadStudentDocument = (studentId: string, file: PickedFile, documentTypeId: number, remarks: string) =>
  upload<unknown>(`/api/StudentDocuments/${enc(studentId)}/upload`, file, { documentTypeId: String(documentTypeId), ...(remarks ? { remarks } : {}) });
export const waiveDocument = (studentId: string, documentTypeId: number, reason: string) => post<unknown>(`/api/StudentDocuments/${enc(studentId)}/waive`, { documentTypeId, reason });
export const voidDocument = (studentId: string, documentId: number) => post<unknown>(`/api/StudentDocuments/${enc(studentId)}/${documentId}/void`, { reason: null });
export const studentDocumentPath = (studentId: string, documentId: number) => `/api/StudentDocuments/${enc(studentId)}/${documentId}/download`;
export const getPendingDocuments = (query: { classId?: number; search?: string }) => api.request<PendingDocuments>('/api/StudentDocuments/pending', { query: { ...query } });

// ---- logins
export interface LoginState { hasLogin: boolean; loginId: string | null; passwordSet: boolean; isActive: boolean }
export interface StudentLoginRow extends LoginState { studentId: string; studentName: string; className: string | null; sectionName: string | null }
export interface GuardianLoginRow extends LoginState { guardianId: number; guardianName: string; relationship: string | null; mobileNumber: string | null; children: string[] }
export interface StaffLogin { loginId: string; displayName: string; roles: string[]; isActive: boolean; canViewPassword: boolean }
export const getStudentLogins = (search: string, classId?: number) => api.request<StudentLoginRow[]>('/api/StudentLogins', { query: { search, classId } });
export const getGuardianLogins = (search: string) => api.request<GuardianLoginRow[]>('/api/GuardianLogins', { query: { search } });
export const resendParentLink = (guardianId: number) => post<{ outcome: string; reason?: string | null; deliveries: { status: string }[] }>(`/api/ParentAccounts/${guardianId}/resend`, {});
export const getStaffLogins = (search: string) => api.request<StaffLogin[]>('/api/StaffLogins', { query: { search } });
export const getStaffPassword = (loginId: string) => api.request<{ password: string }>(`/api/StaffLogins/${enc(loginId)}/password`);
export const resetPassword = (loginId: string, reason: string) => post<{ loginId: string; displayName: string; temporaryPassword: string }>('/api/PasswordReset', { loginId, reason });

// ---- admissions
export type AdmissionStatus = 'APPLICATION_SUBMITTED' | 'REJECTED' | 'ADMITTED' | 'CANCELLED';
export interface Admission {
  admissionId: number;
  applicationNumber: string;
  applicantFullName: string;
  statusName: AdmissionStatus;
  applicationDate: string;
  studentId?: string | null;
  academicYearId: number;
  academicYearName?: string | null;
  appliedClassId: number;
  appliedClassName?: string | null;
  admissionTypeId: number;
  admissionTypeName?: string | null;
}
export interface LinkedGuardian { guardianId: number; name: string; relationship: string; maskedMobile: string; hasWhatsApp: boolean; hasEmail: boolean; consentGivenAt?: string | null }
export interface AdmissionDetail extends Admission {
  siblings?: { studentId: string; studentName: string; className?: string | null; sectionName?: string | null }[];
  warnings?: string[];
  applicantFirstName: string;
  applicantMiddleName?: string | null;
  applicantLastName?: string | null;
  dateOfBirth: string;
  genderId?: number | null;
  genderName?: string | null;
  bloodGroupId?: number | null;
  studentCategoryId?: number | null;
  aadharNumberMasked?: string | null;
  studentNationId?: string | null;
  email?: string | null;
  mobileNumber?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  countryId?: number | null;
  stateId?: number | null;
  districtId?: number | null;
  cityId?: number | null;
  pincode?: string | null;
  guardianName: string;
  guardianRelationship: string;
  guardianMobileNumber: string;
  guardianEmail?: string | null;
  guardianWhatsAppNumber?: string | null;
  guardianConsentRecorded?: boolean;
  guardianId?: number | null;
  existingGuardian?: LinkedGuardian | null;
  additionalGuardians?: LinkedGuardian[];
  previousSchool?: string | null;
  decisionRemarks?: string | null;
  rejectionReason?: string | null;
}
export interface GuardianRequest {
  guardianName: string;
  guardianRelationship: string;
  guardianMobileNumber: string;
  guardianEmail: string | null;
  existingGuardianId?: number | null;
  additionalGuardians?: { guardianId: number; relationship: string }[];
  guardianWhatsAppNumber: string | null;
  guardianWhatsAppSameAsMobile: boolean;
  guardianConsent: boolean;
}
export interface FeeItemSelection { feeTypeId: number; installmentPlan?: string | null; isApplicable?: boolean | null }
export interface AdmissionRequest extends GuardianRequest {
  academicYearId: number;
  appliedClassId: number;
  admissionTypeId: number;
  applicantFirstName: string;
  applicantMiddleName: string | null;
  applicantLastName: string | null;
  dateOfBirth: string;
  genderId: number | null;
  bloodGroupId: number | null;
  studentCategoryId: number | null;
  aadharNumber: string | null;
  studentNationId: string | null;
  email: string | null;
  mobileNumber: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  countryId: number | null;
  stateId: number | null;
  districtId: number | null;
  cityId: number | null;
  pincode: string | null;
  previousSchool: string | null;
}
const admissions = (schoolId: string) => `/api/Admission/${enc(schoolId)}`;
export const getAdmissions = (schoolId: string, status: string) => api.request<Admission[]>(admissions(schoolId), { query: { status } });
export const getAdmission = (schoolId: string, id: number) => api.request<AdmissionDetail>(`${admissions(schoolId)}/${id}`);
export const saveAdmission = (schoolId: string, id: number | null, body: AdmissionRequest) =>
  id === null ? post<AdmissionDetail>(`${admissions(schoolId)}/submit`, body) : put<AdmissionDetail>(`${admissions(schoolId)}/${id}`, body);
export const rejectAdmission = (schoolId: string, id: number, remarks: string) => post<AdmissionDetail>(`${admissions(schoolId)}/${id}/reject`, { remarks });
export const cancelAdmission = (schoolId: string, id: number, remarks: string | null) => post<AdmissionDetail>(`${admissions(schoolId)}/${id}/cancel`, { remarks });
export const confirmAdmission = (schoolId: string, id: number, body: { classSectionId: number; rollNumber: string | null; feeItems: FeeItemSelection[] | null; concessionIds: number[] | null }) =>
  post<AdmissionDetail>(`${admissions(schoolId)}/${id}/confirm`, body);
export interface AdmissionDocument { applicationDocumentId: number; documentTypeName: string; fileName: string }
export const getAdmissionDocuments = (schoolId: string, id: number) => api.request<AdmissionDocument[]>(`${admissions(schoolId)}/${id}/documents`);
export const uploadAdmissionDocument = (schoolId: string, id: number, file: PickedFile, documentTypeId: number) =>
  upload<unknown>(`${admissions(schoolId)}/${id}/documents`, file, { documentTypeId: String(documentTypeId) });
export const removeAdmissionDocument = (schoolId: string, id: number, documentId: number) => api.request<unknown>(`${admissions(schoolId)}/${id}/documents/${documentId}`, { method: 'DELETE' });
export const admissionDocumentPath = (schoolId: string, id: number, documentId: number) => `${admissions(schoolId)}/${id}/documents/${documentId}/download`;

// ---- add an existing student
export interface ExistingStudentRequest extends GuardianRequest {
  admissionNumber: string | null;
  admissionDate: string;
  academicYearId: number;
  classSectionId: number;
  rollNumber: string | null;
  firstName: string;
  middleName: string | null;
  lastName: string | null;
  dateOfBirth: string;
  genderId: number | null;
  bloodGroupId: number | null;
  studentCategoryId: number | null;
  aadharNumber: string | null;
  email: string | null;
  mobileNumber: string | null;
  feeItems: FeeItemSelection[] | null;
  chargeFrom: string | null;
  confirmBackdating: boolean;
  backdatingReason: string | null;
}
export const addExistingStudent = (schoolId: string, body: ExistingStudentRequest) =>
  post<{ studentId: string; fullName: string; warnings?: string[] }>(`/api/StudentOnboarding/${enc(schoolId)}/existing-student`, body);
export interface FeePreview {
  hasFeeStructure: boolean;
  structureName?: string | null;
  chargeFrom: string;
  isBackdated: boolean;
  backdatingAllowed: boolean;
  backdatingMessage?: string | null;
  lines: { feeTypeId: number; feeTypeName: string; isOptional: boolean; amount: number; structureFrequencyName: string; periodsPerYear: number; allowedPlans: { code: string; name: string; remainingAmount?: number | null; backdatedInstallments?: number | null; backdatedAmount?: number | null }[] }[];
}
export const previewFees = (academicYearId: number, classId: number, startDate?: string | null) => api.request<FeePreview>('/api/StudentFee/preview', { query: { academicYearId, classId, startDate } });
export interface SiblingStudent { studentId: string; studentName: string; className: string | null; sectionName: string | null; guardians: LinkedGuardian[] }
export const findSiblings = (classId: number | undefined, search: string) => api.request<SiblingStudent[]>('/api/Guardians/siblings', { query: { classId, search, limit: 20 } });

// ---- employees
export interface LookupItem { id: number; name: string }
export interface EmployeeLookups {
  designations: LookupItem[];
  departments: LookupItem[];
  employmentStatuses: LookupItem[];
  genders: LookupItem[];
  bloodGroups: LookupItem[];
  documentTypes: LookupItem[];
  assignableRoles: { roleId: number; roleName: string }[];
}
export interface EmployeeListItem { employeeId: string; fullName: string; designationName: string; departmentName: string; statusName: string; employmentStatusName: string; mobileNumber: string; isDriver?: boolean }
export interface EmployeeRequest {
  designationId: number;
  departmentId: number;
  employmentStatusId: number | null;
  employeeType: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  genderId: number | null;
  bloodGroupId: number | null;
  dateOfBirth: string;
  email: string | null;
  mobileNumber: string;
  alternateMobile: string | null;
  address: string;
  dateOfJoining: string;
  dateOfLeaving: string | null;
  qualification: string | null;
  monthlySalary?: number;
}
export interface Employee extends Omit<EmployeeRequest, 'monthlySalary' | 'employmentStatusId'> {
  employeeId: string;
  fullName: string;
  employmentStatusId: number;
  designationName: string;
  departmentName: string;
  employmentStatusName: string;
  genderName?: string | null;
  statusName: string;
  photoUrl?: string | null;
  loginId?: string | null;
  loginRoles: string[];
  isDriver?: boolean;
}
export interface EmployeeDocument { employeeDocumentId: number; documentTypeName: string; fileName: string }
const employee = (id: string) => `/api/Employee/${enc(id)}`;
export const getEmployeeLookups = () => api.request<EmployeeLookups>('/api/Employee/lookups');
export const getEmployees = (query: { search?: string; status?: string; page: number; pageSize: number }) => api.request<{ items: EmployeeListItem[]; total: number }>('/api/Employee', { query: { ...query } });
export const getEmployee = (id: string) => api.request<Employee>(employee(id));
export const saveEmployee = (id: string | null, body: EmployeeRequest) => (id === null ? post<Employee>('/api/Employee', body) : put<Employee>(employee(id), body));
export const toggleEmployee = (id: string) => post<Employee>(`${employee(id)}/toggle-status`);
export const uploadEmployeePhoto = (id: string, file: PickedFile) => upload<unknown>(`${employee(id)}/photo`, file);
export const removeEmployeePhoto = (id: string) => post<unknown>(`${employee(id)}/photo/remove`);
export const getEmployeeDocuments = (id: string) => api.request<EmployeeDocument[]>(`${employee(id)}/documents`);
export const uploadEmployeeDocument = (id: string, file: PickedFile, documentTypeId: number) => upload<unknown>(`${employee(id)}/documents`, file, { documentTypeId: String(documentTypeId) });
export const removeEmployeeDocument = (id: string, documentId: number) => post<unknown>(`${employee(id)}/documents/${documentId}/remove`);
export const employeeDocumentPath = (id: string, documentId: number) => `${employee(id)}/documents/${documentId}/download`;
export const createEmployeeLogin = (id: string, roleIds: number[]) =>
  post<{ orgUserId: string; displayName: string; temporaryPassword: string; emailSent: boolean; emailSentTo?: string | null }>(`${employee(id)}/create-login`, { roleIds });
