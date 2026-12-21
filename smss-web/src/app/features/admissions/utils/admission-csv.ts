import { csvCell } from '../../fee-reports/models/fee-report.model';
import { Admission, STATUS_META } from '../models/admission.model';

/**
 * The admissions list as a CSV (built in the browser, opens in Excel): one line per application, in the order given.
 * Only what the list already shows. The Aadhaar number (even masked) and the guardian's contact details are NOT exported.
 * Text goes through the same formula-defusing as every other export (`csvCell`).
 */
export const ADMISSION_CSV_HEADER = ['Application number', 'Applicant name', 'Academic year', 'Applied class', 'Admission type', 'Application date', 'Status', 'Student ID'];

export function admissionsCsv(rows: readonly Admission[]): string {
  const lines: string[][] = [ADMISSION_CSV_HEADER];
  for (const a of rows) {
    lines.push([
      a.applicationNumber,
      a.applicantFullName,
      a.academicYearName ?? '',
      a.appliedClassName ?? '',
      a.admissionTypeName ?? '',
      (a.applicationDate ?? '').slice(0, 10), // yyyy-MM-dd: sorts and filters properly in a spreadsheet
      STATUS_META[a.statusName]?.label ?? a.statusName,
      a.studentId ?? '',
    ]);
  }
  return '\ufeff' + lines.map((l) => l.map(csvCell).join(',')).join('\r\n');
}
