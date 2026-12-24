/** GET /api/Dashboard/school-admin/alerts. Codes and numbers only: this app owns the wording and the links. */
import { DashboardSession } from './school-admin-dashboard.model';

export type AlertCode =
  | 'EMPLOYEE_LEAVE_PENDING'
  | 'STUDENT_LEAVE_PENDING'
  | 'SECTIONS_WITHOUT_CLASS_TEACHER'
  | 'FEES_OVERDUE'
  | 'ATTENDANCE_NOT_MARKED_TODAY'
  | 'PENDING_DOCUMENTS'
  | 'PROMOTION_PENDING'
  | 'PARENT_DETAILS_INCOMPLETE';

/** ATTENTION: something waits. OK: checked, nothing to do. UNAVAILABLE: the check failed (never shown as OK or 0). */
export type AlertSeverity = 'ATTENTION' | 'OK' | 'UNAVAILABLE';

export interface AlertItem {
  code: AlertCode;
  severity: AlertSeverity;
  /** Leave requests, sections, students, parents, ... (null when UNAVAILABLE). */
  count: number | null;
  /** FEES_OVERDUE only: the unpaid amount of the overdue installments. */
  amount: number | null;
}

export interface SchoolAdminAlerts {
  today: string;
  session: DashboardSession | null;
  /** Locked or not-applicable items are not in the list. */
  items: AlertItem[];
}
