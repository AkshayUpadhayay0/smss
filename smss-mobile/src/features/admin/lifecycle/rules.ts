import type { PromotionPreview, PromotionRow } from '../../../api/adminLifecycle';
import type { AcademicYear } from '../../../api/adminDaily';

/** The pair a promotion most likely is (the same rule as smss-web): current into the next open year, else the previous into the current. */
export function defaultYears(years: readonly AcademicYear[]): { source: number | null; target: number | null } {
  const sorted = [...years].sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? ''));
  const current = sorted.find((y) => y.isCurrent) ?? sorted[sorted.length - 1];
  if (!current) return { source: null, target: null };
  const start = current.startDate ?? '';
  const next = sorted.find((y) => (y.startDate ?? '') > start && !y.isClosed && (y.statusName ?? 'Active') === 'Active');
  if (next) return { source: current.academicYearId, target: next.academicYearId };
  const previous = [...sorted].reverse().find((y) => (y.startDate ?? '') < start);
  return { source: previous?.academicYearId ?? current.academicYearId, target: previous ? current.academicYearId : null };
}

/** What a run would do now: the ready rows plus the blocked rows that were ticked one by one. */
export const willDo = (preview: PromotionPreview, overrides: ReadonlySet<string>): PromotionRow[] =>
  preview.rows.filter((x) => x.decision != null && (x.status === 'READY' || (x.status === 'BLOCKED' && overrides.has(x.studentId))));

/** A reason the server accepts for an override, a correction or a void. */
export const longEnough = (reason: string) => reason.trim().length >= 10;
