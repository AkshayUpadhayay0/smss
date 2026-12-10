import { FEATURES, FeatureCode } from '../../../../core/config/features';

/** What else stops working when a feature is locked: shown in the confirmation before it is (Docs/feature-lock-design.md). */
export const FEATURE_WARNINGS: Partial<Record<FeatureCode, string>> = {
  [FEATURES.STUDENTS]: 'No new student can be added, so Attendance, Fees, Homework and the other modules work only for the students already there.',
  [FEATURES.PROMOTION]: 'Students cannot be moved into the next year, so Attendance and Fees have no one in it.',
  [FEATURES.STUDENT_LEAVING]: 'Leavers cannot be recorded: they stay on rosters and keep being billed. Transfer Certificates covers only earlier leavers.',
  [FEATURES.FEE_SETUP]: 'Fee Setup is needed for transport billing, and for a new year’s fee structures (Transport, Fees).',
  [FEATURES.FEES]: 'No collecting or voiding (receipts can still be reprinted). Finance gets no new fee income and fee reminders stop.',
  [FEATURES.FINANCE]: 'Salaries are hidden, and a fee payment that has a refund cannot be voided (Fees, Employees).',
  [FEATURES.TIMETABLE]: 'In a new school or year, teachers cannot post homework, tests or marks (Homework, Assessments, Examinations).',
  [FEATURES.ATTENDANCE]: 'Report cards get no new attendance figures (Examinations).',
  [FEATURES.EXAMINATIONS]: 'Students and parents also lose report cards already published, until it is unlocked.',
  [FEATURES.EMPLOYEES]: 'No new staff or staff logins (Timetable, class teachers), and salaries cannot be changed (Finance).',
  [FEATURES.CALENDAR]: 'No new holidays can be added for the attendance report (Attendance).',
  [FEATURES.TRANSPORT]: 'Students on transport keep being billed until their transport is removed. Live Dashboard has nothing new to show.',
  [FEATURES.LIVE_TRACKING]: 'The driver app cannot start a trip.',
};

/** The two the card also shows at all times: they are easy to miss in a new school or year. */
const CARD_NOTES: readonly FeatureCode[] = [FEATURES.TIMETABLE, FEATURES.FEE_SETUP];

export function warningFor(code: string): string | null {
  return FEATURE_WARNINGS[code as FeatureCode] ?? null;
}

export function cardNoteFor(code: string): string | null {
  return CARD_NOTES.includes(code as FeatureCode) ? warningFor(code) : null;
}
