/**
 * SINGLE SOURCE OF TRUTH for who may see / enter each route. Both the route guard (roleGuard) and the sidebar read
 * this and nothing else — never repeat a role list anywhere.
 *
 * Role strings are the role NAMES the API returns in `user.roles` and in the JWT role claim (not the role codes).
 * Names are editable in Master Data → Role, so renaming a role there changes who can enter these routes. Keep the
 * names here in step with the API (and see the note in CLAUDE.md about moving the API to role codes).
 *
 * FAIL CLOSED: a route with no entry here is blocked for everyone. Add new routes below.
 */
export const ROLES = {
  SUPER_ADMIN: 'Super Admin',
  SCHOOL_ADMIN: 'School Admin',
  PRINCIPAL: 'Principal',
  ADMISSION_STAFF: 'Admission Staff',
  /** Runs the school store (Inventory). Lands on /inventory after login. */
  STORE_KEEPER: 'Store Keeper',
  TEACHER: 'Teacher',
  ACCOUNTANT: 'Accountant',
  STUDENT: 'Student',
  GUARDIAN: 'Guardian',
  /** A driver's own login. It has NO screens in the web app yet, so it appears in no ROUTE_ROLES entry (fail closed). */
  DRIVER: 'Driver',
} as const;

/** Any signed-in user, whatever their roles (also covers custom roles created in Master Data). */
export const AUTHENTICATED = 'authenticated' as const;

export type RouteAccess = readonly string[] | typeof AUTHENTICATED;

/**
 * Keys are absolute route patterns; `:param` matches any single segment.
 * "/dashboard" must stay open to every signed-in user: it is where denied users are sent, so restricting it
 * would create a redirect loop.
 */
export const ROUTE_ROLES: Readonly<Record<string, RouteAccess>> = {
  '/dashboard': AUTHENTICATED,

  // The parent's screens (the parent shell, mounted at /family): ONLY a Guardian login. A Student or a staff login that opens them is denied (fail closed), and the Guardian role appears in NO staff route below.
  '/family': [ROLES.GUARDIAN],
  '/family/children/:studentId': [ROLES.GUARDIAN],
  '/family/notices': [ROLES.GUARDIAN],
  '/family/calendar': [ROLES.GUARDIAN],
  '/family/account': [ROLES.GUARDIAN],
  '/family/account/change-password': [ROLES.GUARDIAN],
  '/change-password': AUTHENTICATED,
  // Where a locked (paid) feature's URL lands: any signed-in user of the main layout.
  '/feature-locked': AUTHENTICATED,

  // School-side page: the API resolves the school from the token (400 for accounts without one, e.g. Super Admin).
  // Every school role may OPEN it (the API hands non-admins a limited, read-only profile); only the School Admin sees Edit (the API enforces it too).
  '/school-profile': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/students': [ROLES.SCHOOL_ADMIN],
  // Bringing students in without an application (Add Existing Student, Excel import): School Admin and Admission Staff (the API re-checks: CanOnboardStudents). Not the Principal.
  '/students/onboard-existing': [ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF],
  '/students/import': [ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF],
  // Student / Guardian login screens: School Admin and Admission Staff (the API re-checks: CanManageEmployees). Resetting a password stays School Admin only.
  '/students/student-logins': [ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF],
  '/students/guardian-logins': [ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF],
  // The read-only directory of currently enrolled students (identification fields only; the API re-checks). Admission Staff may not open /students.
  '/student-directory': [ROLES.ADMISSION_STAFF],
  '/student-directory/:studentId': [ROLES.ADMISSION_STAFF],
  // A Teacher's own students (read-only; the API scopes them to the sections they are class teacher of or teach in)
  '/my-students': [ROLES.TEACHER],
  '/my-students/:studentId': [ROLES.TEACHER],
  // The Accountant opens a student to collect / void payments; the page shows them the Fees tab only (no Profile tab)
  '/students/:studentId': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT],
  // Students missing a required document: School Admin, Principal and Admission Staff (the API re-checks). A Teacher sees the statuses on the student page only.
  '/student-documents': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  // Parents whose WhatsApp number or email is still missing: School Admin, Principal and Admission Staff edit them (the API re-checks).
  '/parent-details': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  // Promotion, transfer certificates and the mid-year section change: School Admin, Principal and Admission Staff (23 Dec 2026; the API re-checks: CanHandleStudentRecords).
  '/promotion': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  '/promotion/pending': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  '/transfer-certificates': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  // Student leaving (record, correct, list) and the mid-year section change (Stage 8a / 8c): School Admin and Principal only (the API re-checks).
  // Recording a student leaving: School Admin, Principal and Admission Staff (the API re-checks: CanRecordLeaving). Leaving with unpaid dues stays School Admin / Principal (see the page and the API).
  '/student-leaving': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  '/section-change': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  // Parent records that share a mobile number, and the merge: School Admin and Principal only (the API re-checks).
  '/duplicate-parents': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  // Admission applications: School Admin, Principal and Admission Staff add, edit, confirm and reject them (the API re-checks).
  '/admissions': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  '/admissions/new': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  '/admissions/:admissionId': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  '/admissions/:admissionId/edit': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.ADMISSION_STAFF],
  '/school-setup/import-masters': [ROLES.SCHOOL_ADMIN],
  '/school-setup/academic-year': [ROLES.SCHOOL_ADMIN],
  '/school-setup/academic-setup': [ROLES.SCHOOL_ADMIN],
  '/school-setup/classes': [ROLES.SCHOOL_ADMIN],
  '/school-setup/sections': [ROLES.SCHOOL_ADMIN],
  '/school-setup/subjects': [ROLES.SCHOOL_ADMIN],
  '/school-setup/document-types': [ROLES.SCHOOL_ADMIN],
  // ID card template + branding (School Admin only; the API enforces it too)
  '/school-setup/id-card': [ROLES.SCHOOL_ADMIN],
  // Push notification settings: fee reminders (School Admin only; the API enforces it too)
  '/school-setup/notifications': [ROLES.SCHOOL_ADMIN],
  '/school-setup/class-subjects': [ROLES.SCHOOL_ADMIN],
  '/school-setup/employee-designations': [ROLES.SCHOOL_ADMIN],
  '/school-setup/employee-departments': [ROLES.SCHOOL_ADMIN],
  '/fee-setup/fee-types': [ROLES.SCHOOL_ADMIN],
  '/fee-setup/fee-structures': [ROLES.SCHOOL_ADMIN],
  '/fee-setup/fee-concessions': [ROLES.SCHOOL_ADMIN],
  '/fee-setup/tax-types': [ROLES.SCHOOL_ADMIN],
  // The late fee rule and its version history: School Admin changes it, the Accountant reads it (the API lets the Principal READ it too; they have no screen for it yet).
  '/fee-setup/late-fee': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT],
  '/fee-setup/fee-structures/new': [ROLES.SCHOOL_ADMIN],
  '/fee-setup/fee-structures/:feeStructureId/edit': [ROLES.SCHOOL_ADMIN],
  // Calendar: every role of a school reads it (the page only shows Add / Edit / Delete to School Admin and Principal; the API re-checks)
  '/calendar': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.TEACHER, ROLES.ACCOUNTANT, ROLES.STUDENT, ROLES.ADMISSION_STAFF, ROLES.STORE_KEEPER],
  // Attendance: the class teacher marks it (the API re-checks they are THAT section's teacher); a School Admin may also
  '/attendance/mark': [ROLES.TEACHER, ROLES.SCHOOL_ADMIN],
  // Monthly attendance report: School Admin and Principal (read-only) for any section; a Teacher gets it for the section they are class teacher of (the API enforces which)
  '/attendance/report': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.TEACHER],
  // Homework (publish + view): a Teacher sets it for what the Timetable says they teach, a School Admin for any section; a Student reads their own section's.
  // Principal / Accountant / Guardian have no access yet. The API re-checks every action (eligibility, ownership, section).
  '/homework': [ROLES.TEACHER, ROLES.SCHOOL_ADMIN],
  '/homework/my': [ROLES.STUDENT],
  // Assessments (internal class tests): a Teacher records them for what the Timetable says they teach, a School Admin for any section; a Student reads their own marks.
  // Principal / Accountant / Admission Staff / Guardian have no access. The API re-checks every action (eligibility, ownership, section, mapping).
  '/assessments': [ROLES.TEACHER, ROLES.SCHOOL_ADMIN],
  '/assessments/my': [ROLES.STUDENT],
  // Notices: the School Admin and Principal publish / edit / delete them; EVERY school role reads the ones addressed to it (the API decides which).
  '/notices': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/notices/my': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.TEACHER, ROLES.ACCOUNTANT, ROLES.STUDENT, ROLES.ADMISSION_STAFF, ROLES.STORE_KEEPER],
  // Leave: any staff member with a login applies for their own leave; the School Admin and Principal decide staff leave; the class teacher
  // (or a School Admin) records and decides student leave. The API re-checks every action (e.g. WHICH class teacher).
  // Admission Staff are employees with a login too, so they apply for their own leave like the others (the API lets any employee do it; they still cannot see or decide anyone's requests).
  '/leave/my': [ROLES.TEACHER, ROLES.PRINCIPAL, ROLES.ACCOUNTANT, ROLES.SCHOOL_ADMIN, ROLES.STORE_KEEPER, ROLES.ADMISSION_STAFF],
  '/leave/requests': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  // A Student's own leave (apply, follow, cancel while Pending); the class teacher / School Admin still decide it from Student Leave
  '/leave/mine': [ROLES.STUDENT],
  '/leave/students': [ROLES.TEACHER, ROLES.SCHOOL_ADMIN],
  // Timetable: the School Admin builds it (bell schedule + weekly grid per section); a Teacher reads their own
  '/school-setup/periods': [ROLES.SCHOOL_ADMIN],
  '/timetable': [ROLES.SCHOOL_ADMIN],
  '/timetable/my': [ROLES.TEACHER],
  // My Profile: an employee login's own record, read-only (Teacher, Principal, Accountant, Admission Staff). A School Admin login is the school itself, not an employee.
  '/my-profile': [ROLES.TEACHER, ROLES.PRINCIPAL, ROLES.ACCOUNTANT, ROLES.ADMISSION_STAFF, ROLES.STORE_KEEPER],
  // My Profile for a Student login: their own record, read-only (GET /api/Student/me; every other student read stays closed to Student logins)
  '/my-student-profile': [ROLES.STUDENT],
  // A Student's own fees, read-only (GET /api/Student/me/fees); the staff fee screens stay closed to Student logins
  '/my-fees': [ROLES.STUDENT],
  // Examination / Report Card setup (stage 1): the School Admin configures; the Principal reads (read-only); a Teacher reads only the exam schedule. The API enforces the same.
  // The literal routes ("new", "blank") must stay listed BEFORE ":schemeId" so they match first.
  '/examinations/grade-scales': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/examinations/schemes': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/examinations/schemes/new': [ROLES.SCHOOL_ADMIN],
  '/examinations/schemes/blank': [ROLES.SCHOOL_ADMIN],
  '/examinations/schemes/:schemeId': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  // Stage 5a: report card look and design. The School Admin edits; the Principal reads (the API enforces the same).
  '/examinations/report-card-settings': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/examinations/activity-areas': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/examinations/schedule': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.TEACHER],
  // Stage 2: marks entry and the class report. The Principal reads; what a Teacher may enter or review is decided per section and subject by the API.
  '/examinations/marks': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.TEACHER],
  '/examinations/class-report': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.TEACHER],
  // Stage 3: results and publishing. The School Admin publishes; the Principal and the section's class teacher read (the API decides which sections). A Student reads only their own published cards.
  '/examinations/results': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL, ROLES.TEACHER],
  '/my-report-cards': [ROLES.STUDENT],
  // Employees (staff records, documents, creating logins): School Admin only
  // School finance: salaries, expenses and other income are for the School Admin and the Accountant only (the API enforces it). The Principal gets the report totals only.
  '/finance/reports': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL],
  '/finance/payroll': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT],
  '/finance/expenses': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT],
  '/finance/income': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT],
  '/finance/vehicle-earnings': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT],
  '/finance/transactions': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT],
  '/finance/cash-book': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT],

  // Employees: School Admin, and Admission Staff (23 Dec 2026) without salaries and without the School Admin / Principal / Accountant roles (the API re-checks: CanManageEmployees).
  '/employees': [ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF],
  '/employees/new': [ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF],
  '/employees/staff-logins': [ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF],
  '/employees/:employeeId': [ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF],
  '/employees/:employeeId/edit': [ROLES.SCHOOL_ADMIN, ROLES.ADMISSION_STAFF],
  // Transport (areas, vehicles, drivers): the School Admin manages; the Principal reads (the screens hide every write button; the API enforces the same).
  '/transport/live': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/transport/areas': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/transport/vehicles': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/transport/drivers': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  '/transport/student-buses': [ROLES.SCHOOL_ADMIN, ROLES.PRINCIPAL],
  // Fee dashboard + reports: read-only for the Principal (the API sends canManage=false; the screens hide drill-down / export)
  '/fee-dashboard': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL],
  // Fee Status of a class teacher's own section (read-only; the API checks WHICH teacher). The School Admin has the fee dashboard and reports instead.
  '/fee-status': [ROLES.TEACHER],
  '/fee-reports/class': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL],
  '/fee-reports/concessions-given': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL],
  // The Late fee report: School Admin, Accountant and Principal (read-only; the API re-checks).
  '/fee-reports/late-fee': [ROLES.SCHOOL_ADMIN, ROLES.ACCOUNTANT, ROLES.PRINCIPAL],

  // Inventory & Stock (Stage 1). The Store Keeper and School Admin work it; the Principal only READS the Dashboard and Items (no write screen at all, and the API sends canManage = false).
  '/inventory': [ROLES.SCHOOL_ADMIN, ROLES.STORE_KEEPER, ROLES.PRINCIPAL],
  '/inventory/items': [ROLES.SCHOOL_ADMIN, ROLES.STORE_KEEPER, ROLES.PRINCIPAL],
  '/inventory/add-stock': [ROLES.SCHOOL_ADMIN, ROLES.STORE_KEEPER],
  '/inventory/adjustments': [ROLES.SCHOOL_ADMIN, ROLES.STORE_KEEPER],
  '/inventory/issues': [ROLES.SCHOOL_ADMIN, ROLES.STORE_KEEPER],
  '/inventory/suppliers': [ROLES.SCHOOL_ADMIN, ROLES.STORE_KEEPER],
  '/inventory/guide': [ROLES.SCHOOL_ADMIN, ROLES.STORE_KEEPER],

  '/schools': [ROLES.SUPER_ADMIN],
  '/schools/add': [ROLES.SUPER_ADMIN],
  '/schools/:schoolId/edit': [ROLES.SUPER_ADMIN],
  '/schools/:schoolId/view': [ROLES.SUPER_ADMIN],
  '/schools/:schoolId/profile': [ROLES.SUPER_ADMIN],
  '/schools/:schoolId/whatsapp': [ROLES.SUPER_ADMIN],

  // Enquiries from the public website (Contact Us / Request a Demo): Super Admin only; the API re-checks every call
  '/enquiries': [ROLES.SUPER_ADMIN],

  // Self-service school registration requests from the public website (approve / reject): Super Admin only; the API re-checks every call
  '/school-registrations': [ROLES.SUPER_ADMIN],

  // Subscription & billing (what SMSS charges schools): Super Admin only; the API re-checks every call
  '/subscriptions': [ROLES.SUPER_ADMIN],
  '/invoices': [ROLES.SUPER_ADMIN],

  // Company Finance (SMSS's own employees, expenses, salary payments and financial overview): Super Admin only; the API re-checks every call
  '/company/overview': [ROLES.SUPER_ADMIN],
  '/company/employees': [ROLES.SUPER_ADMIN],
  '/company/expenses': [ROLES.SUPER_ADMIN],

  '/masters/board-type': [ROLES.SUPER_ADMIN],
  '/masters/school-type': [ROLES.SUPER_ADMIN],
  '/masters/school-level': [ROLES.SUPER_ADMIN],
  '/masters/status': [ROLES.SUPER_ADMIN],
  '/masters/role': [ROLES.SUPER_ADMIN],
  '/masters/religion-category': [ROLES.SUPER_ADMIN],
  '/masters/blood-group': [ROLES.SUPER_ADMIN],
  '/masters/gender': [ROLES.SUPER_ADMIN],
  '/masters/student-category': [ROLES.SUPER_ADMIN],
  '/masters/admission-type': [ROLES.SUPER_ADMIN],

  // Throwaway page; delete together with src/app/dev.
  '/dev/components-preview': [ROLES.SUPER_ADMIN],
  // Add school-side routes (profile, …) here as they are built.
};

const clean = (url: string): string => {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '');
  return path === '' ? '/' : path;
};

/** The ROUTE_ROLES entry for a concrete URL (params resolved), or null when the route is not listed. */
export function accessFor(url: string): RouteAccess | null {
  const segments = clean(url).split('/');
  for (const [pattern, access] of Object.entries(ROUTE_ROLES)) {
    const parts = pattern.split('/');
    if (parts.length === segments.length && parts.every((p, i) => p.startsWith(':') || p === segments[i])) return access;
  }
  return null;
}

const norm = (role: string) => role.trim().toLowerCase();

/** True when a user holding `userRoles` may open `url`. Unlisted routes are denied. */
export function canAccess(url: string, userRoles: readonly string[]): boolean {
  const access = accessFor(url);
  if (access === null) return false; // fail closed
  if (access === AUTHENTICATED) return true;
  const have = new Set(userRoles.map(norm));
  return access.some((r) => have.has(norm(r)));
}
