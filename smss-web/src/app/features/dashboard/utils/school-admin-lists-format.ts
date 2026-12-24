import { describeWhen } from '../../calendar/utils/calendar-dates';
import { SchoolEvent } from '../../calendar/models/calendar.model';
import { STATUS_META } from '../../admissions/models/admission.model';
import { Notice } from '../../notices/models/notice.model';
import { audienceLabel, publishedLabel } from '../../notices/utils/notice-format';
import { RecentAdmission } from '../models/school-admin-lists.model';

export interface EventRow { id: number; title: string; color: string; when: string; ongoing: boolean }
export interface NoticeRow { id: number; title: string; audience: string; published: string }
export interface AdmissionRow { id: number; name: string; number: string; className: string; date: string; statusLabel: string; tone: string }

/** "20 Dec 2026" from "2026-12-20" (no Date-in-time-zone surprises). */
export function dayLabel(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Colour dot, title, and "22 – 24 Oct 2026 · All day" or the time. */
export function eventRows(events: readonly SchoolEvent[]): EventRow[] {
  return events.map((e) => ({ id: e.eventId, title: e.eventTitle, color: /^#[0-9a-f]{6}$/i.test(e.colorHex) ? e.colorHex : 'var(--color-text-muted)', when: describeWhen(e), ongoing: !!e.isOngoing }));
}

export function noticeRows(notices: readonly Notice[]): NoticeRow[] {
  return notices.map((n) => ({ id: n.noticeId, title: n.title, audience: audienceLabel(n.audience), published: publishedLabel(n.publishedAt) }));
}

/** The real status of each application, as the Admissions list names and colours it (an unknown code is shown as it is, in grey). */
export function admissionRows(items: readonly RecentAdmission[]): AdmissionRow[] {
  return items.map((a) => {
    const meta = (STATUS_META as Record<string, { label: string; tone: string }>)[a.status];
    return { id: a.admissionId, name: a.applicantName, number: a.applicationNumber, className: a.appliedClass, date: dayLabel(a.applicationDate), statusLabel: meta?.label ?? a.status, tone: meta?.tone ?? 'gray' };
  });
}
