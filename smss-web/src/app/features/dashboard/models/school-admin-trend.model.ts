/** GET /api/Dashboard/school-admin/attendance-trend and /fee-trend: the two charts of the School Admin dashboard. Numbers only. */
import { DashboardSession } from './school-admin-dashboard.model';

/** Why a trend has nothing to draw (the server's TrendEmptyReasons). */
export type TrendEmptyReason = 'NO_YEAR' | 'OUTSIDE_YEAR' | 'NO_SCHOOL_DAYS' | 'NO_FEE_SETUP';

export interface AttendanceTrendPoint {
  /** ISO date of a SCHOOL day (never a Sunday, a Holiday event or a day outside the year). */
  date: string;
  marked: number;
  present: number;
  /** present / marked x 100, one decimal; null = nobody marked that school day: a gap, never 0. */
  presentPercent: number | null;
}

export interface AttendanceTrend {
  today: string;
  session: DashboardSession | null;
  /** The last 14 school days, oldest first (fewer early in a year). */
  days: AttendanceTrendPoint[];
  daysMarked: number;
  /** present / marked over every mark of those days; null when no day is marked. */
  averagePercent: number | null;
  emptyReason: TrendEmptyReason | null;
}

export interface FeeTrendMonth {
  /** ISO date, the first of the month. */
  month: string;
  /** "Nov 2026" */
  label: string;
  /** Fees received that month against the viewed year's installments: the Fee Collected card's own definition. */
  amount: number;
  /** The month the Fee Collected card shows. */
  isCurrent: boolean;
}

export interface FeeTrend {
  today: string;
  session: DashboardSession | null;
  viewedMonth: string;
  /** The last 6 months of the viewed year, oldest first; months before the year began are not here. */
  months: FeeTrendMonth[];
  emptyReason: TrendEmptyReason | null;
}
