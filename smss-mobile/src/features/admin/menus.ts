import type { IconName } from '../../components/Icon';
import type { FeatureCode } from '../lock/rules';

export interface MenuItem {
  title: string;
  subtitle: string;
  icon: IconName;
  feature: FeatureCode;
  /** Set once the screen is in the app. */
  route?: string;
}

// The design's three tab menus. A row with no route is not in the app yet (a later phase): it is listed but cannot be opened.
export const STUDENT_MENU: MenuItem[] = [
  { title: 'Students', subtitle: 'Student list and profiles', icon: 'users', feature: 'STUDENTS', route: '/(admin)/student-list' },
  { title: 'Admissions', subtitle: 'Applications', icon: 'user-plus', feature: 'STUDENTS', route: '/(admin)/admissions' },
  { title: 'Pending documents', subtitle: 'Missing papers', icon: 'file-text', feature: 'STUDENTS', route: '/(admin)/pending-documents' },
  { title: 'Add existing student', subtitle: 'Already studying here', icon: 'user-check', feature: 'STUDENTS', route: '/(admin)/add-student' },
  { title: 'Import students', subtitle: 'From a file', icon: 'upload', feature: 'STUDENTS', route: '/(admin)/import-students' },
  { title: 'Student login', subtitle: 'Create or reset', icon: 'key', feature: 'STUDENTS', route: '/(admin)/student-logins' },
  { title: 'Guardian login', subtitle: 'Create or reset', icon: 'key', feature: 'STUDENTS', route: '/(admin)/guardian-logins' },
  { title: 'Student leave', subtitle: 'Leave requests', icon: 'calendar', feature: 'LEAVE', route: '/(admin)/leaves?tab=student' },
  { title: 'Promotion', subtitle: 'Move a class up', icon: 'trending-up', feature: 'PROMOTION', route: '/(admin)/promotion' },
  { title: 'Change section', subtitle: 'Same class, this year', icon: 'repeat', feature: 'SECTION_CHANGE', route: '/(admin)/section-change' },
  { title: 'Student leaving', subtitle: 'Left or transferred out', icon: 'log-out', feature: 'STUDENT_LEAVING', route: '/(admin)/student-leaving' },
  { title: 'Transfer certificates', subtitle: 'Issue and print', icon: 'award', feature: 'TRANSFER_CERTIFICATES', route: '/(admin)/certificates' },
];

export const FEE_MENU: MenuItem[] = [
  { title: 'Collect fee', subtitle: 'Take a payment and give a receipt', icon: 'credit-card', feature: 'FEES', route: '/(admin)/fee-collect' },
  { title: 'Fee dashboard', subtitle: 'Collected and outstanding', icon: 'bar-chart-2', feature: 'FEES', route: '/(admin)/fee-dashboard' },
  { title: 'Class-wise report', subtitle: 'Status of each class', icon: 'list', feature: 'FEES', route: '/(admin)/class-fees' },
];

export const STAFF_MENU: MenuItem[] = [
  { title: 'All employees', subtitle: 'Staff list', icon: 'users', feature: 'EMPLOYEES', route: '/(admin)/employees' },
  { title: 'Add employee', subtitle: 'New staff member', icon: 'user-plus', feature: 'EMPLOYEES', route: '/(admin)/employee-form' },
  { title: 'Staff login', subtitle: 'Create or reset', icon: 'key', feature: 'EMPLOYEES', route: '/(admin)/staff-logins' },
  { title: 'Payroll', subtitle: 'Salaries paid and due', icon: 'credit-card', feature: 'FINANCE', route: '/(admin)/payroll' },
];
