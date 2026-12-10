import { FeatureCode } from '../../../core/config/features';
import { formatInr } from '../../../core/utils/currency';
import { PrincipalDashboard, PrincipalDashboardPart } from '../models/principal-dashboard.model';
import { DashAlert, DashStatCard, alertRow, plural, statCard } from './role-dashboard-format';

type Open = (code: FeatureCode) => boolean;

/** The module a headline card reports on. The student head count stays: the student list stays readable. */
const CARD_FEATURE: Readonly<Record<string, FeatureCode>> = { staff: 'EMPLOYEES', attendance: 'ATTENDANCE', collected: 'FEES', outstanding: 'FEES', rate: 'FEES' };

const down = (d: PrincipalDashboard, ...parts: PrincipalDashboardPart[]) => parts.some((p) => d.partsUnavailable.includes(p));

/** Collected as a share of what is due, one decimal; "—" when nothing is billed yet. */
export function collectionRate(collected: number, due: number): string {
  return due > 0 ? `${Math.round((collected * 1000) / due) / 10}%` : '—';
}

/**
 * The six headline cards. The Principal reads the Fee dashboard's numbers (collected / outstanding for the current academic year) but has no screen to collect or drill
 * into, so the fee cards link to the read-only Fee Dashboard and the head-count cards have no link.
 */
export function buildPrincipalStats(d: PrincipalDashboard, open: Open = () => true): DashStatCard[] {
  const s = d.stats;
  const year = d.academicYearName;
  const noFees = (id: string, label: string, tone: 'success' | 'warning' | 'primary'): DashStatCard => ({
    id, label, value: 'No fee structure yet', note: year ? `Nothing is assigned for ${year}` : 'No academic year', link: '/fee-dashboard', tone, unavailable: false,
  });
  const cards: DashStatCard[] = [
    statCard({ id: 'students', label: 'Total students', value: String(s.totalStudents ?? 0), note: year ? `Enrolled in ${year}` : 'Active students', link: null, tone: 'primary' }, down(d, 'students') || s.totalStudents == null),
    statCard({ id: 'staff', label: 'Total staff', value: String(s.totalStaff ?? 0), note: 'Active employees', link: null, tone: 'info' }, down(d, 'staff') || s.totalStaff == null),
    statCard(
      {
        id: 'attendance',
        label: "Today's attendance",
        value: s.attendancePercentToday == null ? 'Not marked yet' : `${s.attendancePercentToday}%`,
        note: `${s.attendancePresentToday ?? 0} present of ${s.attendanceMarkedToday ?? 0} marked`,
        link: '/attendance/report',
        tone: 'success',
      },
      down(d, 'attendance'),
    ),
    ...(!d.hasFeeSetup && !down(d, 'fees') ? [noFees('collected', 'Fees received', 'success'), noFees('outstanding', 'Fee outstanding', 'warning'), noFees('rate', 'Collection rate', 'primary')] : [
    statCard({ id: 'collected', label: 'Fees received', value: formatInr(s.feeCollected ?? 0), note: year ? `For ${year}` : 'This academic year', link: '/fee-dashboard', tone: 'success' }, down(d, 'fees') || s.feeCollected == null),
    statCard({ id: 'outstanding', label: 'Fee outstanding', value: formatInr(s.feeOutstanding ?? 0), note: year ? `Still to collect for ${year}` : 'Still to collect', link: '/fee-dashboard', tone: 'warning' }, down(d, 'fees') || s.feeOutstanding == null),
    statCard(
      { id: 'rate', label: 'Collection rate', value: collectionRate(s.feeCollected ?? 0, s.feeTotalDue ?? 0), note: `of ${formatInr(s.feeTotalDue ?? 0)} billed`, link: '/fee-dashboard', tone: 'primary' },
      down(d, 'fees') || s.feeCollected == null || s.feeTotalDue == null,
    ),
    ]),
  ];
  return cards.filter((c) => !CARD_FEATURE[c.id] || open(CARD_FEATURE[c.id]));
}

/** Things waiting for the Principal. A count of 0 is a "clear" row, not a missing one. */
export function buildPrincipalAlerts(d: PrincipalDashboard, open: Open = () => true): DashAlert[] {
  const a = d.alerts;
  const rows = [
    alertRow('employeeLeave', 'Employee leave awaiting your decision', a.pendingEmployeeLeaves, down(d, 'employeeLeave'), (n) => `${plural(n, 'request')} waiting for a decision`, 'No requests waiting', '/leave/requests'),
    alertRow('admissionsConfirm', 'Applications waiting to be confirmed', a.applicationsWaitingToBeConfirmed, down(d, 'admissions'), (n) => `${plural(n, 'application')} added, not yet confirmed`, 'No applications waiting to be confirmed', '/admissions'),
    alertRow('pendingDocuments', 'Students with pending documents', a.studentsWithPendingDocuments, down(d, 'documents'), (n) => `${plural(n, 'student')} missing a required document`, 'No pending documents', '/student-documents'),
    alertRow('parentDetails', 'Parent details to complete', a.parentDetailsToComplete, down(d, 'guardians'), (n) => `${plural(n, 'parent')} missing a WhatsApp number or an email`, 'All parent details are complete', '/parent-details'),
  ];
  return rows.filter((r) => open(r.id === 'employeeLeave' ? 'LEAVE' : 'STUDENTS'));
}
