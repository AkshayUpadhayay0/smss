import { FEATURES, FeatureCode } from '../../../core/config/features';

/**
 * Which modules are core (usable from the start) and which are paid add-ons (the owner's rule), for every word the public site says about it. Keyed by FeatureCode, so a new
 * feature does not compile until it is put on one side. `paid` = locked for a newly registered school (lut_features.is_default = false); the API's copy
 * of that list is FeatureCodes.PaidByDefault and `npm run build` stops when the two differ (scripts/plan-rules.mjs).
 */
/** The owner's billing promise, in one place: every page that states it uses these words. Change the notice period here. */
export const NOTICE_DAYS = 30;
export const FREE_UNTIL_SUBSCRIPTION = `You can use SMSS free until we set up a subscription with your school. We agree the terms with you first, and give you ${NOTICE_DAYS} days’ written notice before the first invoice. Nothing is charged automatically.`;

export interface PlanModule {
  plan: 'core' | 'paid';
  name: string;
  text: string;
}

export const PLAN_MODULES: Record<FeatureCode, PlanModule> = {
  [FEATURES.STUDENTS]: { plan: 'core', name: 'Students and admissions', text: 'applications, student profiles, guardians, documents and Excel import' },
  [FEATURES.PROMOTION]: { plan: 'core', name: 'Promotion', text: 'move students into the next academic year' },
  [FEATURES.STUDENT_LEAVING]: { plan: 'core', name: 'Student leaving', text: 'record the students who leave' },
  [FEATURES.FEE_SETUP]: { plan: 'core', name: 'Fee setup', text: 'fee types, class fee structures, concessions and late fees' },
  [FEATURES.FEES]: { plan: 'core', name: 'Fee collection', text: 'instalments, recorded payments, receipts and dues reports' },
  [FEATURES.TIMETABLE]: { plan: 'core', name: 'Timetable', text: 'bell schedules and weekly timetables' },
  [FEATURES.ATTENDANCE]: { plan: 'core', name: 'Attendance', text: 'daily class attendance and reports' },
  [FEATURES.HOMEWORK]: { plan: 'core', name: 'Homework', text: 'homework by class and subject' },
  [FEATURES.ASSESSMENTS]: { plan: 'core', name: 'Class tests', text: 'class and unit test marks' },
  [FEATURES.EMPLOYEES]: { plan: 'core', name: 'Employees', text: 'staff records, documents and logins' },
  [FEATURES.LEAVE]: { plan: 'core', name: 'Leave', text: 'staff and student leave requests' },
  [FEATURES.NOTICES]: { plan: 'core', name: 'Notices', text: 'notices to staff, students and guardians' },
  [FEATURES.CALENDAR]: { plan: 'core', name: 'Calendar', text: 'holidays, exams and school events' },
  [FEATURES.TRANSPORT]: { plan: 'core', name: 'Transport', text: 'areas, vehicles, drivers and transport fees' },
  [FEATURES.LIVE_TRACKING]: { plan: 'core', name: 'Live bus tracking', text: 'see a bus while its driver is on duty' },
  [FEATURES.EXAMINATIONS]: { plan: 'paid', name: 'Examinations and report cards', text: 'grading, exam marks, results and printed report cards' },
  [FEATURES.FINANCE]: { plan: 'paid', name: 'School finance', text: 'salaries, expenses, income, cash book and fee refunds' },
  [FEATURES.INVENTORY]: { plan: 'paid', name: 'Inventory', text: 'items, suppliers, stock and issues' },
  [FEATURES.SECTION_CHANGE]: { plan: 'paid', name: 'Section change', text: 'move a student to another section during the year' },
  [FEATURES.TRANSFER_CERTIFICATES]: { plan: 'paid', name: 'Transfer certificates', text: 'issue transfer certificates' },
};

const modules = (plan: PlanModule['plan']) => Object.values(PLAN_MODULES).filter((m) => m.plan === plan);
export const CORE_MODULES = modules('core');
export const PAID_MODULES = modules('paid');

/** "A, B and C" of the paid modules, leaving out any that the sentence around it already names. */
export function paidNames(except: FeatureCode[] = []): string {
  const names = PAID_MODULES.filter((m) => !except.some((c) => PLAN_MODULES[c] === m)).map((m) => m.name);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
}
