/** GET /api/Dashboard/school-admin/recent-admissions. The applicant's name and the application number identify the line; no phone, Aadhaar, e-mail or guardian is ever sent. */
export interface RecentAdmission {
  admissionId: number;
  applicationNumber: string;
  applicantName: string;
  appliedClass: string;
  /** yyyy-MM-dd */
  applicationDate: string;
  /** The ADMISSION_STATUS code. */
  status: string;
}
