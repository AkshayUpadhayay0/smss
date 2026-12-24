import { AlertCode, AlertItem } from '../models/school-admin-alerts.model';
import { count, inr } from './school-admin-dashboard-format';

export type AlertTone = 'attention' | 'ok' | 'unavailable';

export interface AlertRow {
  code: AlertCode;
  tone: AlertTone;
  text: string;
  /** The screen that handles it; absent when it could not be read (nothing useful to open). */
  link?: string;
}

/** Where each alert goes. Every path is in ROUTE_ROLES for the School Admin; a locked feature's alert is never sent, so a link never leads to a locked screen. */
const LINKS: Record<AlertCode, string> = {
  EMPLOYEE_LEAVE_PENDING: '/leave/requests',
  STUDENT_LEAVE_PENDING: '/leave/students',
  SECTIONS_WITHOUT_CLASS_TEACHER: '/school-setup/academic-setup',
  FEES_OVERDUE: '/fee-dashboard',
  ATTENDANCE_NOT_MARKED_TODAY: '/attendance/report',
  PENDING_DOCUMENTS: '/student-documents',
  PROMOTION_PENDING: '/promotion/pending',
  PARENT_DETAILS_INCOMPLETE: '/parent-details',
};

const plural = (n: number, one: string, many: string): string => `${count(n)} ${n === 1 ? one : many}`;

/** The sentence of one alert. OK text says what was checked; ATTENTION text says what waits; UNAVAILABLE says it could not be checked. */
export function alertText(item: AlertItem): string {
  const n = item.count ?? 0;
  if (item.severity === 'UNAVAILABLE') return `${LABELS[item.code]} could not be checked`;
  const ok = item.severity === 'OK';
  switch (item.code) {
    case 'EMPLOYEE_LEAVE_PENDING': return ok ? 'No staff leave requests waiting' : `${plural(n, 'staff leave request', 'staff leave requests')} waiting`;
    case 'STUDENT_LEAVE_PENDING': return ok ? 'No student leave requests waiting' : `${plural(n, 'student leave request', 'student leave requests')} waiting`;
    case 'SECTIONS_WITHOUT_CLASS_TEACHER': return ok ? 'Every section has a class teacher' : `${plural(n, 'section has', 'sections have')} no class teacher`;
    case 'FEES_OVERDUE': return ok ? 'No overdue fees' : `${plural(n, 'student has', 'students have')} overdue fees${item.amount != null ? ` (${inr(item.amount)})` : ''}`;
    case 'ATTENDANCE_NOT_MARKED_TODAY': return ok ? "Today's attendance is marked in every section" : `Attendance not marked today in ${plural(n, 'section', 'sections')}`;
    case 'PENDING_DOCUMENTS': return ok ? 'No student is missing a document' : `${plural(n, 'student is', 'students are')} missing a document`;
    case 'PROMOTION_PENDING': return ok ? 'No student is waiting for promotion' : `${plural(n, 'student is', 'students are')} waiting for promotion`;
    case 'PARENT_DETAILS_INCOMPLETE': return `${plural(n, 'parent needs', 'parents need')} WhatsApp or email details`;
  }
}

const LABELS: Record<AlertCode, string> = {
  EMPLOYEE_LEAVE_PENDING: 'Staff leave requests',
  STUDENT_LEAVE_PENDING: 'Student leave requests',
  SECTIONS_WITHOUT_CLASS_TEACHER: 'Class teachers',
  FEES_OVERDUE: 'Overdue fees',
  ATTENDANCE_NOT_MARKED_TODAY: "Today's attendance",
  PENDING_DOCUMENTS: 'Pending documents',
  PROMOTION_PENDING: 'Promotion',
  PARENT_DETAILS_INCOMPLETE: 'Parent details',
};

const ORDER: Record<AlertTone, number> = { attention: 0, unavailable: 1, ok: 2 };

/** Rows for the panel: what needs doing first, then what could not be checked, then the green ticks. The server's order is kept inside each group. */
export function alertRows(items: readonly AlertItem[]): AlertRow[] {
  return items
    .map((i, index): [AlertRow, number] => {
      const tone: AlertTone = i.severity === 'ATTENTION' ? 'attention' : i.severity === 'OK' ? 'ok' : 'unavailable';
      return [{ code: i.code, tone, text: alertText(i), link: tone === 'unavailable' ? undefined : LINKS[i.code] }, index];
    })
    .sort((a, b) => ORDER[a[0].tone] - ORDER[b[0].tone] || a[1] - b[1])
    .map(([row]) => row);
}
