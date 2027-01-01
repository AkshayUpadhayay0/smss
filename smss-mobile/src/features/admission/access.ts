import { useSession } from '../../auth/session';

// Admission Staff use the (admin) route group. This list is every screen in it they may open: anything not listed sends them Home (fail closed).
// Names are the route names under app/(admin). The server is still the authority on what each one may do.
const ADMISSION_ROUTES: ReadonlySet<string> = new Set([
  '(tabs)',
  'admissions',
  'admission-form',
  'admission/[admissionId]',
  'add-student',
  'import-students',
  'student-logins',
  'guardian-logins',
  'student/[studentId]',
  'pending-documents',
  'promotion',
  'section-change',
  'student-leaving',
  'certificates',
  'employees',
  'employee-form',
  'employee/[employeeId]',
  'staff-logins',
  'calendar',
  'my-notices',
  'my-leave',
  'profile',
]);

export const admissionMayOpen = (routeName: string): boolean => ADMISSION_ROUTES.has(routeName);

export const useIsAdmissionStaff = (): boolean => useSession().role === 'ADMISSION_STAFF';
