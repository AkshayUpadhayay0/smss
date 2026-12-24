/** GET /api/Student/directory (Admission Staff only). Mirrors StudentDirectoryDtos.cs: identification fields only. */
export interface DirectoryStudent {
  studentId: string;
  admissionNumber: string;
  fullName: string;
  /** yyyy-MM-dd */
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

export interface DirectoryPage {
  total: number;
  page: number;
  pageSize: number;
  students: DirectoryStudent[];
}

export interface DirectoryFilters {
  classId?: number;
  sectionId?: number;
  search?: string;
  page: number;
  pageSize: number;
}

export const placeLabel = (s: Pick<DirectoryStudent, 'className' | 'sectionName'>): string =>
  s.className ? s.className + (s.sectionName ? ' – ' + s.sectionName : '') : '—';
