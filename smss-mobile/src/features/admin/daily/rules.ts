// Pure rules of the daily screens (unit-tested).
import type { SaveEvent, SchoolEvent } from '../../../api/adminDaily';
import { daysInMonth, formatFull, formatTime, weekdayMonFirst, ymd, type Ymd } from '../../../lib/dates';

/** A month as weeks of 7 cells, Monday first; null = a day of another month. */
export function monthCells(year: number, month: number): (Ymd | null)[][] {
  const cells: (Ymd | null)[] = Array(weekdayMonFirst(ymd(year, month, 1))).fill(null);
  for (let d = 1; d <= daysInMonth(year, month); d++) cells.push(ymd(year, month, d));
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** Events of a day (a multi-day event is on every day of it), by start time. */
export const eventsOn = <E extends Pick<SchoolEvent, 'startDate' | 'endDate' | 'eventTitle'> & { startTime?: string | null }>(day: Ymd, events: readonly E[]): E[] =>
  events.filter((e) => e.startDate <= day && e.endDate >= day).sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? '') || a.eventTitle.localeCompare(b.eventTitle));

export function eventWhen(e: Pick<SchoolEvent, 'startDate' | 'endDate' | 'isAllDay' | 'startTime' | 'endTime'>): string {
  const days = e.startDate === e.endDate ? formatFull(e.startDate) : `${formatFull(e.startDate)} – ${formatFull(e.endDate)}`;
  return e.isAllDay || !e.startTime || !e.endTime ? `${days} · All day` : `${days} · ${formatTime(e.startTime)} – ${formatTime(e.endTime)}`;
}

/** The first thing wrong with an event, or null. */
export function eventProblem(e: SaveEvent): string | null {
  if (!e.eventTitle.trim()) return 'Enter a title.';
  if (!e.eventCategoryId) return 'Choose a category.';
  if (e.endDate < e.startDate) return 'The end date cannot be before the start date.';
  if (!e.isAllDay && (!e.startTime || !e.endTime)) return 'Choose the start and end time.';
  if (!e.isAllDay && e.startDate === e.endDate && e.endTime! <= e.startTime!) return 'The end time must be after the start time.';
  return null;
}

export function ageText(seconds: number | null): string {
  if (seconds === null) return 'no location yet';
  const s = Math.max(0, Math.round(seconds));
  if (s < 10) return 'just now';
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}

/** The server sends UTC instants, sometimes without the Z; shown in the phone's local time, as the web does. */
export function publishedText(iso: string): string {
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return '';
  const h = d.getHours();
  return `${formatFull(ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()))}, ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
