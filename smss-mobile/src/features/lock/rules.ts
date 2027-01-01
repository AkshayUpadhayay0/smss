// What the per-school feature lock hides in the app (unit-tested; no React Native imports). The API refuses a locked call whatever the app shows.

export type FeatureCode = 'STUDENTS' | 'EMPLOYEES' | 'TRANSPORT' | 'FINANCE' | 'FEES' | 'ATTENDANCE' | 'TIMETABLE' | 'HOMEWORK' | 'ASSESSMENTS' | 'EXAMINATIONS' | 'LEAVE' | 'NOTICES' | 'CALENDAR' | 'LIVE_TRACKING' | 'PROMOTION' | 'STUDENT_LEAVING' | 'SECTION_CHANGE' | 'TRANSFER_CERTIFICATES' | 'FEE_SETUP' | 'INVENTORY';
export type IsOpen = (code: FeatureCode) => boolean;

/** Until the server has said so (or if it cannot be asked) everything is open: the screens stay as they are. */
export const openIn = (codes: readonly string[] | undefined): IsOpen => (code) => !codes || codes.includes(code);

// The bottom tabs that belong to a feature (by route name). A tab that is not listed is always there.
export const TEACHER_TABS = { attendance: 'ATTENDANCE', homework: 'HOMEWORK', marks: 'EXAMINATIONS', leave: 'LEAVE' } as const;
export const STUDENT_TABS = { timetable: 'TIMETABLE', homework: 'HOMEWORK', marks: 'ASSESSMENTS', notices: 'NOTICES' } as const;
export const ADMIN_TABS = { students: 'STUDENTS', fees: 'FEES', staff: 'EMPLOYEES' } as const;
export const CHILD_BOTTOM_TABS = { timetable: 'TIMETABLE', homework: 'HOMEWORK', marks: 'EXAMINATIONS', notices: 'NOTICES' } as const;
export const FAMILY_TABS = { notices: 'NOTICES', calendar: 'CALENDAR' } as const;

/** The Tabs.Screen option that takes a locked tab out of the bar. */
export const tabHref = (open: IsOpen, code: FeatureCode): { href?: null } => (open(code) ? {} : { href: null });

/** True when none of these is open: the screen then says so calmly instead of looking half empty. */
export const allLocked = (open: IsOpen, codes: readonly FeatureCode[]): boolean => codes.every((c) => !open(c));
export const STUDENT_HOME_FEATURES: readonly FeatureCode[] = ['LIVE_TRACKING', 'ATTENDANCE', 'TIMETABLE', 'HOMEWORK', 'LEAVE'];
export const TEACHER_HOME_FEATURES: readonly FeatureCode[] = ['ATTENDANCE', 'TIMETABLE', 'FEES', 'LEAVE'];
