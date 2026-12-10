/**
 * The lockable features (Docs/feature-lock-design.md) and which screens belong to each. The codes are the API's (lut_features). This is the ONE route list:
 * the sidebar, the search, the route guard and the screens all read it. The API refuses a locked call whatever the web shows.
 */
export const FEATURES = {
  EXAMINATIONS: 'EXAMINATIONS',
  FINANCE: 'FINANCE',
  INVENTORY: 'INVENTORY',
  PROMOTION: 'PROMOTION',
  STUDENT_LEAVING: 'STUDENT_LEAVING',
  SECTION_CHANGE: 'SECTION_CHANGE',
  TRANSFER_CERTIFICATES: 'TRANSFER_CERTIFICATES',
} as const;

export type FeatureCode = (typeof FEATURES)[keyof typeof FEATURES];

export const FEATURE_LOCKED_CODE = 'FEATURE_LOCKED';
export const FEATURE_LOCKED_MESSAGE = 'This feature is only available in the paid version.';

/** A route prefix covers the page itself and everything below it. */
const ROUTE_FEATURES: readonly (readonly [string, FeatureCode])[] = [
  ['/examinations', FEATURES.EXAMINATIONS],
  ['/my-report-cards', FEATURES.EXAMINATIONS],
  ['/finance', FEATURES.FINANCE],
  ['/inventory', FEATURES.INVENTORY],
  ['/promotion', FEATURES.PROMOTION],
  ['/student-leaving', FEATURES.STUDENT_LEAVING],
  ['/section-change', FEATURES.SECTION_CHANGE],
  ['/transfer-certificates', FEATURES.TRANSFER_CERTIFICATES],
];

export function featureForUrl(url: string): FeatureCode | null {
  const path = url.split(/[?#]/)[0];
  return ROUTE_FEATURES.find(([prefix]) => path === prefix || path.startsWith(prefix + '/'))?.[1] ?? null;
}
