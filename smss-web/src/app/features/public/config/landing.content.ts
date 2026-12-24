import { FEATURES as CODES } from '../../../core/config/features';
import { IconName } from '../../../shared/components/icon/icons';
import { paidNames } from './plans';

/**
 * The words of the home page. There are deliberately NO prices. A paid feature (one that is locked for a school until SMSS switches it on) is marked:
 * which modules are paid is decided in ./plans.ts; keep the marks in step with it.
 */
export interface NavLink {
  label: string;
  /** In-page anchor on the home page ("/#features") or a page route. */
  route: string;
  fragment?: string;
}

/** Header navigation (also reused by the footer). */
export const PUBLIC_NAV: NavLink[] = [
  { label: 'Features', route: '/', fragment: 'features' },
  { label: 'Modules', route: '/', fragment: 'modules' },
  { label: 'How it works', route: '/', fragment: 'how-it-works' },
  { label: 'Our schools', route: '/', fragment: 'schools' },
  { label: 'Why SMSS', route: '/', fragment: 'about' },
  { label: 'Contact', route: '/contact' },
];

export const AUDIENCES = ['School administrators', 'Teachers', 'Accountants', 'Students & guardians'];

export interface Feature {
  icon: IconName;
  tone: 'purple' | 'orange' | 'green';
  kicker: string;
  title: string;
  text: string;
  chips: string[];
}

export const FEATURES: Feature[] = [
  { icon: 'home', tone: 'purple', kicker: '01 / CONTROL', title: 'One view of your school', text: 'Keep school information organised with dedicated workspaces and role-based access for the people who need it.', chips: ['Admin', 'Teacher', 'Family'] },
  { icon: 'smartphone', tone: 'orange', kicker: '02 / ACCESS', title: 'Work from anywhere', text: 'A mobile-friendly experience for the office, classroom or school gate.', chips: ['Desktop', 'Tablet', 'Mobile'] },
  { icon: 'shield', tone: 'green', kicker: '03 / PROTECTION', title: 'Access with confidence', text: 'Keep school records private with role-based permissions and separated school data.', chips: ['Protected records', 'Access by role'] },
];

export type ModuleCategory = 'academics' | 'administration' | 'communication';

export const MODULE_FILTERS: { value: ModuleCategory | 'all'; label: string }[] = [
  { value: 'all', label: 'All modules' },
  { value: 'academics', label: 'Academics' },
  { value: 'administration', label: 'Administration' },
  { value: 'communication', label: 'Communication' },
];

export interface ModuleInfo {
  category: ModuleCategory;
  icon: IconName;
  title: string;
  text: string;
  /** The words of the "Paid" mark, when something in the module is paid. */
  paid?: string;
  highlight?: boolean;
}

export const MODULES: ModuleInfo[] = [
  { category: 'administration', icon: 'inbox', title: 'Admissions', text: 'Track applications, documents and admission decisions in one pipeline.' },
  { category: 'administration', icon: 'users', title: 'Students & guardians', text: 'Maintain student profiles, guardian details, ID cards and bulk imports.' },
  { category: 'academics', icon: 'calendar-check', title: 'Attendance', text: 'Record daily class attendance and review attendance reports.' },
  { category: 'academics', icon: 'file-text', title: 'Examinations', text: 'Manage grading, marks entry, results and printable report cards.', paid: 'Paid' },
  { category: 'administration', icon: 'indian-rupee', title: 'Fees & finance', text: 'Fee structures, concessions, receipts and collection reports are included. School finance (salaries, expenses, income, cash book) is paid.', paid: 'Finance is paid' },
  { category: 'academics', icon: 'clock', title: 'Timetable', text: 'Set bell schedules and weekly timetables for classes and teachers.' },
  { category: 'communication', icon: 'megaphone', title: 'Notices & communication', text: 'Share updates with staff, students and guardians, with read tracking.' },
  { category: 'communication', icon: 'layers', title: 'Connected by design', text: 'School information flows across modules, helping your team work from one consistent source.', highlight: true },
];

/** Paid features that have no card of their own. */
export const OTHER_PAID = paidNames([CODES.EXAMINATIONS, CODES.FINANCE]);

export const STEPS: { title: string; text: string }[] = [
  { title: 'Register your school', text: 'Fill in a short form and confirm your email. You get the School Admin login right away.' },
  { title: 'Set up your workspace', text: 'Add classes, sections, subjects and staff, or import your data.' },
  { title: 'Start managing daily work', text: 'Handle admissions, attendance and fee collection from one place, and results with Examinations (paid).' },
];

export const WHY: { icon: IconName; title: string; text: string }[] = [
  { icon: 'building-2', title: 'Designed for multiple schools', text: 'Each school has its own private workspace, branding and data.' },
  { icon: 'lock', title: 'Clear role-based access', text: 'Admins, principals, teachers, accountants, students and guardians see what they need.' },
  { icon: 'bar-chart', title: 'Useful reports', text: 'Bring attendance and fee collection into view, and examination results with Examinations (paid).' },
  { icon: 'graduation-cap', title: 'Student and parent portal', text: 'Give families access to homework, fees and school notices, and results with Examinations (paid).' },
];

export const IMPACT: { title: string; text: string; paid?: string }[] = [
  { title: 'Admissions', text: 'From application to enrolment' },
  { title: 'Student records', text: 'One organised student profile' },
  { title: 'Attendance', text: 'Daily classroom visibility' },
  { title: 'Examinations', text: 'Marks, grades and results', paid: 'Paid' },
  { title: 'Fees', text: 'Collections and receipts' },
  { title: 'Communication', text: 'Keep families in the loop' },
];

export const PILLS: { title: string; paid?: string }[] = [
  { title: 'Admissions' },
  { title: 'Student records' },
  { title: 'Attendance' },
  { title: 'Examinations', paid: 'Paid' },
  { title: 'Fees & receipts' },
  { title: 'Timetable' },
  { title: 'Notices' },
  { title: 'Parent portal' },
  { title: 'Reports' },
];

export const FAQ: { question: string; answer: string }[] = [
  { question: 'Can SMSS manage more than one school?', answer: 'Yes. SMSS is designed for a multi-school setup, with separate school workspaces and role-based access.' },
  { question: 'Can we import our existing student data?', answer: 'SMSS supports data import workflows. The exact format and migration steps can be confirmed during your onboarding discussion.' },
  { question: 'Can teachers and parents use the platform?', answer: 'Yes. Access can be organised by role, so staff, students and guardians can use the areas relevant to them.' },
  { question: 'Is SMSS free?', answer: 'It is free to start: registering costs nothing and needs no credit card. Some modules are paid add-ons, and continued use is billed per student under a subscription that we set up with your school. Nothing bills automatically.' },
  { question: 'How do we get started?', answer: 'Register your school free on this website: confirm your email and you get the School Admin login right away. Or request a demo first.' },
];
