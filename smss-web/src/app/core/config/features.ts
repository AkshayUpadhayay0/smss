/**
 * The lockable features (Docs/feature-lock-design.md) and which screens belong to each. The codes are the API's (lut_features). This is the ONE route list:
 * the sidebar, the search, the route guard and the screens all read it. The API refuses a locked call whatever the web shows.
 */
export const FEATURES = {
  STUDENTS: 'STUDENTS',
  PROMOTION: 'PROMOTION',
  STUDENT_LEAVING: 'STUDENT_LEAVING',
  SECTION_CHANGE: 'SECTION_CHANGE',
  TRANSFER_CERTIFICATES: 'TRANSFER_CERTIFICATES',
  FEE_SETUP: 'FEE_SETUP',
  FEES: 'FEES',
  FINANCE: 'FINANCE',
  TIMETABLE: 'TIMETABLE',
  ATTENDANCE: 'ATTENDANCE',
  HOMEWORK: 'HOMEWORK',
  ASSESSMENTS: 'ASSESSMENTS',
  EXAMINATIONS: 'EXAMINATIONS',
  EMPLOYEES: 'EMPLOYEES',
  LEAVE: 'LEAVE',
  NOTICES: 'NOTICES',
  CALENDAR: 'CALENDAR',
  TRANSPORT: 'TRANSPORT',
  LIVE_TRACKING: 'LIVE_TRACKING',
  INVENTORY: 'INVENTORY',
} as const;

export type FeatureCode = (typeof FEATURES)[keyof typeof FEATURES];

export const FEATURE_LOCKED_CODE = 'FEATURE_LOCKED';
export const FEATURE_LOCKED_MESSAGE = 'This feature is only available in the paid version.';

/**
 * A route prefix covers the page itself and everything below it. NOT listed on purpose: /students and a student's page (readable while Students is locked),
 * /my-fees (the receipts stay reachable while Fees is locked), School Setup, the dashboard and the profiles.
 */
const ROUTE_FEATURES: readonly (readonly [string, FeatureCode])[] = [
  ['/students/onboard-existing', FEATURES.STUDENTS],
  ['/students/import', FEATURES.STUDENTS],
  ['/students/student-logins', FEATURES.STUDENTS],
  ['/students/guardian-logins', FEATURES.STUDENTS],
  ['/admissions', FEATURES.STUDENTS],
  ['/my-students', FEATURES.STUDENTS],
  ['/student-documents', FEATURES.STUDENTS],
  ['/student-directory', FEATURES.STUDENTS],
  ['/parent-details', FEATURES.STUDENTS],
  ['/duplicate-parents', FEATURES.STUDENTS],
  ['/promotion', FEATURES.PROMOTION],
  ['/student-leaving', FEATURES.STUDENT_LEAVING],
  ['/section-change', FEATURES.SECTION_CHANGE],
  ['/transfer-certificates', FEATURES.TRANSFER_CERTIFICATES],
  ['/fee-setup', FEATURES.FEE_SETUP],
  ['/fee-dashboard', FEATURES.FEES],
  ['/fee-reports', FEATURES.FEES],
  ['/fee-status', FEATURES.FEES],
  ['/finance', FEATURES.FINANCE],
  ['/timetable', FEATURES.TIMETABLE],
  ['/attendance', FEATURES.ATTENDANCE],
  ['/homework', FEATURES.HOMEWORK],
  ['/assessments', FEATURES.ASSESSMENTS],
  ['/examinations', FEATURES.EXAMINATIONS],
  ['/my-report-cards', FEATURES.EXAMINATIONS],
  ['/employees', FEATURES.EMPLOYEES],
  ['/leave', FEATURES.LEAVE],
  ['/notices', FEATURES.NOTICES],
  ['/family/notices', FEATURES.NOTICES],
  ['/calendar', FEATURES.CALENDAR],
  ['/family/calendar', FEATURES.CALENDAR],
  ['/transport/live', FEATURES.LIVE_TRACKING],
  ['/transport/areas', FEATURES.TRANSPORT],
  ['/transport/vehicles', FEATURES.TRANSPORT],
  ['/transport/drivers', FEATURES.TRANSPORT],
  ['/transport/student-buses', FEATURES.TRANSPORT],
  ['/inventory', FEATURES.INVENTORY],
];

/** Pages that need a second feature besides the one of their prefix. */
const ALSO_NEEDS: Readonly<Record<string, FeatureCode>> = { '/finance/vehicle-earnings': FEATURES.TRANSPORT };

/** Every feature a page needs: it is locked when any one of them is. */
export function featuresForUrl(url: string): FeatureCode[] {
  const also = ALSO_NEEDS[url.split(/[?#]/)[0]];
  return [featureForUrl(url), also].filter((c): c is FeatureCode => !!c);
}

export function featureForUrl(url: string): FeatureCode | null {
  const path = url.split(/[?#]/)[0];
  return ROUTE_FEATURES.find(([prefix]) => path === prefix || path.startsWith(prefix + '/'))?.[1] ?? null;
}
