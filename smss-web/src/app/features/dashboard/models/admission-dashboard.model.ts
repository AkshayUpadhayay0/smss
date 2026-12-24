import { DashboardAdmission } from './dashboard-shared.model';

/** GET /api/AdmissionDashboard/summary (Admission Staff only). Mirrors AdmissionDashboardDtos.cs. */

/** 'documents' = enrolled students; 'applicationDocuments' = open applications. */
export type AdmissionDashboardPart = 'applications' | 'documents' | 'applicationDocuments';

export interface AdmissionStatusCount {
  /** APPLICATION_SUBMITTED (Application added) / ADMITTED (Confirmed) / REJECTED / CANCELLED */
  statusName: string;
  count: number;
}

export interface EnrolledMissingDocuments {
  studentId: string;
  fullName: string;
  admissionNumber: string;
  className: string | null;
  sectionName: string | null;
  missing: string[];
}

export interface AdmissionMissingDocuments {
  admissionId: number;
  applicationNumber: string;
  applicantFullName: string;
  statusName: string;
  applicationDate: string;
  missingDocuments: string[];
}

export interface AdmissionDashboard {
  today: string;
  /** Every status in pipeline order, zero-filled. Empty when applications are unavailable. */
  byStatus: AdmissionStatusCount[];
  totalApplications: number | null;
  /** Dated in the last 7 days, today included. */
  newThisWeek: number | null;
  /** Enrolled students missing at least one required document: the same figure as the Pending documents page. */
  missingDocumentsCount: number | null;
  missingDocuments: EnrolledMissingDocuments[];
  /** Open applications missing at least one required document. */
  applicationsMissingDocumentsCount: number | null;
  applicationsMissingDocuments: AdmissionMissingDocuments[];
  recentApplications: DashboardAdmission[];
  partsUnavailable: AdmissionDashboardPart[];
}
