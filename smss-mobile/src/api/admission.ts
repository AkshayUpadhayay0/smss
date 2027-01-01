import { api } from './index';

// The Admission Staff's own reads. The full student record is closed to them; the directory gives identification fields only.
export interface AdmissionSummary {
  today: string;
  byStatus: { statusName: 'APPLICATION_SUBMITTED' | 'ADMITTED' | 'REJECTED' | 'CANCELLED'; count: number }[];
  totalApplications: number | null;
  newThisWeek: number | null;
  missingDocumentsCount: number | null;
  missingDocuments: { studentId: string; fullName: string; admissionNumber: string; className: string | null; sectionName: string | null; missing: string[] }[];
  applicationsMissingDocumentsCount: number | null;
  applicationsMissingDocuments: { admissionId: number; applicationNumber: string; applicantFullName: string; missingDocuments: string[] }[];
  recentApplications: { admissionId: number; applicationNumber: string; applicantFullName: string; statusName: 'APPLICATION_SUBMITTED' | 'ADMITTED' | 'REJECTED' | 'CANCELLED'; applicationDate: string; appliedClassName?: string | null }[];
  /** "applications" / "documents" / "applicationDocuments": shown as unavailable, never as zero */
  partsUnavailable: string[];
}
export interface DirectoryStudent {
  studentId: string;
  admissionNumber: string;
  fullName: string;
  dateOfBirth: string;
  primaryGuardianName: string | null;
  rollNumber: string | null;
  className: string | null;
  sectionName: string | null;
  academicYearName: string;
}
export interface DirectoryProfile extends DirectoryStudent {
  admissionDate: string;
  statusName: string;
}
export const getAdmissionSummary = () => api.request<AdmissionSummary>('/api/AdmissionDashboard/summary');
export const getDirectory = (query: { search?: string; page: number; pageSize: number }) => api.request<{ total: number; students: DirectoryStudent[] }>('/api/Student/directory', { query: { ...query } });
export const getDirectoryStudent = (studentId: string) => api.request<DirectoryProfile>(`/api/Student/directory/${encodeURIComponent(studentId)}`);
