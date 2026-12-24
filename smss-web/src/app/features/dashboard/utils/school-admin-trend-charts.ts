import type { ApexOptions } from 'ng-apexcharts';
import { formatInr } from '../../../core/utils/currency';
import { AttendanceTrend, FeeTrend, TrendEmptyReason } from '../models/school-admin-trend.model';
import { inr, percent } from './school-admin-dashboard-format';
import { ChartColors, FALLBACK_COLORS } from './super-admin-charts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-08" -> "8 Dec" (no Date object: no time-zone surprises). */
export function dayLabel(isoDate: string): string {
  const [, m, d] = isoDate.split('-').map(Number);
  return `${d} ${MONTHS[m - 1] ?? ''}`;
}

/** A lighter shade of a #rrggbb colour (towards white); anything else is returned as it is. */
export function tint(hex: string, amount: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const channel = (i: number) => Math.round(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) + (255 - parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)) * amount);
  return '#' + [0, 1, 2].map((i) => channel(i).toString(16).padStart(2, '0')).join('');
}

/** Words for a trend with nothing to draw. */
export function trendEmptyText(reason: TrendEmptyReason | null, yearName?: string): string {
  switch (reason) {
    case 'NO_YEAR': return 'No academic year has been set up yet.';
    case 'OUTSIDE_YEAR': return 'Today is outside the academic year you are viewing.';
    case 'NO_SCHOOL_DAYS': return 'This academic year has no school day yet.';
    case 'NO_FEE_SETUP': return `No fee structure has been set up for ${yearName ?? 'this academic year'} yet.`;
    default: return 'Nothing to show yet.';
  }
}

/** Height of both trend charts: the same, so the two cards line up. */
export const TREND_CHART_HEIGHT = 260;

const BASE_CHART = { fontFamily: 'inherit', toolbar: { show: false }, zoom: { enabled: false }, animations: { enabled: true, speed: 400 } };

/** Attendance of the last school days as an area: a day nobody marked is a gap (null), never a drop to 0. The tooltip says "93.3% (28 of 30 present)". */
export function attendanceAreaOptions(t: AttendanceTrend, c: ChartColors = FALLBACK_COLORS): ApexOptions {
  return {
    chart: { ...BASE_CHART, type: 'area', height: TREND_CHART_HEIGHT },
    series: [{ name: 'Present', data: t.days.map((p) => p.presentPercent) }],
    colors: [c.success],
    stroke: { curve: 'smooth', width: 2.5 },
    fill: { type: 'gradient', gradient: { shadeIntensity: 1, opacityFrom: 0.35, opacityTo: 0.04, stops: [0, 95, 100] } },
    markers: { size: 4, strokeWidth: 2, hover: { size: 6 } },
    dataLabels: { enabled: false },
    xaxis: { categories: t.days.map((p) => dayLabel(p.date)), axisBorder: { show: false }, axisTicks: { show: false }, labels: { rotate: 0, hideOverlappingLabels: true, style: { fontSize: '11px' } } },
    yaxis: { min: 0, max: 100, tickAmount: 4, labels: { formatter: (v: number) => `${Math.round(v)}%` } },
    grid: { borderColor: c.grid, strokeDashArray: 4 },
    legend: { show: false },
    tooltip: { y: { formatter: (_v: number, o?: { dataPointIndex: number }) => {
      const p = o ? t.days[o.dataPointIndex] : undefined;
      return p && p.marked > 0 ? `${percent(p.present, p.marked)} (${p.present} of ${p.marked} present)` : 'Not marked';
    } } },
  } as ApexOptions;
}

/** Fees received per month as bars; the month the Fee Collected card shows is the strong colour, the others are lighter. Axis = whole rupees, tooltip = exact paise. */
export function feeBarOptions(t: FeeTrend, c: ChartColors = FALLBACK_COLORS): ApexOptions {
  return {
    chart: { ...BASE_CHART, type: 'bar', height: TREND_CHART_HEIGHT },
    series: [{ name: 'Fees received', data: t.months.map((m) => m.amount) }],
    colors: t.months.map((m) => (m.isCurrent ? c.primary : tint(c.primary, 0.6))),
    plotOptions: { bar: { borderRadius: 8, borderRadiusApplication: 'end', columnWidth: '50%', distributed: true } },
    dataLabels: { enabled: false },
    xaxis: { categories: t.months.map((m) => m.label), axisBorder: { show: false }, axisTicks: { show: false }, labels: { rotate: 0, hideOverlappingLabels: true, style: { fontSize: '11px' } } },
    yaxis: { min: 0, labels: { formatter: (v: number) => inr(v) } },
    grid: { borderColor: c.grid, strokeDashArray: 4 },
    legend: { show: false },
    tooltip: { y: { formatter: (v: number) => formatInr(v) } },
  } as ApexOptions;
}

/** The text alternative of the attendance chart: what a sighted reader sees, in one sentence. */
export function attendanceSummary(t: AttendanceTrend): string {
  const marked = t.days.filter((d) => d.marked > 0);
  if (marked.length === 0 || t.averagePercent === null) return 'Attendance chart: no day has been marked in this period.';
  const low = marked.reduce((a, b) => ((b.presentPercent ?? 100) < (a.presentPercent ?? 100) ? b : a));
  const last = marked[marked.length - 1];
  return `Attendance over the last ${t.days.length} school days: average ${percent(t.averagePercent, 100)} across ${marked.length} marked ${marked.length === 1 ? 'day' : 'days'}. Lowest ${percent(low.present, low.marked)} on ${dayLabel(low.date)}. Latest ${percent(last.present, last.marked)} on ${dayLabel(last.date)}.`;
}

/** The text alternative of the fee chart. */
export function feeSummary(t: FeeTrend): string {
  if (t.months.length === 0) return 'Fees chart: nothing received in this period.';
  const cur = t.months.find((m) => m.isCurrent) ?? t.months[t.months.length - 1];
  const best = t.months.reduce((a, b) => (b.amount > a.amount ? b : a));
  return `Fees received over the last ${t.months.length} months of this academic year: ${cur.label} ${formatInr(cur.amount)}. Highest month ${best.label} ${formatInr(best.amount)}.`;
}
