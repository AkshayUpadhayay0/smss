// The pure rules of school setup, the same as smss-web's (unit-tested). The server is the authority for every one of them.
import type { AssignmentRow, CopyPart, NotificationRequest, NotificationSettings, OfferingClass, OfferingRequest, SlotRequest, YearClassSubjects, YearOffering, YearSubjectsRequest, YearUsage } from '../../../api/adminSetup';
import type { FeatureCode } from '../../lock/rules';

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const wholeIn = (text: string, min: number, max: number) => /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= max;
export const validOrder = (text: string) => wholeIn(text, 1, 32767);
export const HEX = /^#[0-9A-Fa-f]{6}$/;

/** "2026-27" across two calendar years, "2027" inside one, null otherwise. */
export function academicYearName(start: string, end: string): string | null {
  if (!start || !end || end <= start) return null;
  const s = Number(start.slice(0, 4));
  const e = Number(end.slice(0, 4));
  if (e === s) return String(s);
  return e === s + 1 ? `${s}-${String(e % 100).padStart(2, '0')}` : null;
}

export function usageText(u: YearUsage | undefined): string {
  if (!u) return '';
  const items: [number, string, string?][] = [
    [u.enrolments, 'enrolment'], [u.feeStructures, 'fee structure'], [u.attendanceRows, 'attendance record'], [u.timetableEntries, 'timetable slot'],
    [u.classTeachers, 'class teacher row'], [u.homework, 'homework', 'homework'], [u.tests, 'class test'], [u.events, 'event'],
  ];
  return items.filter(([n]) => n > 0).map(([n, one, many]) => plural(n, one, many)).join(', ');
}

export const COPY_PARTS: { part: CopyPart; label: string; hint: string; feature?: FeatureCode; optIn?: boolean }[] = [
  { part: 'CLASSES_SECTIONS', label: 'Classes and sections', hint: 'Which run this year, with their capacity.' },
  { part: 'FEE_STRUCTURES', label: 'Fee structures', hint: 'Of each class offered this year; every line starts on its first day.', feature: 'FEE_SETUP', optIn: true },
  { part: 'SUBJECTS', label: 'Subjects', hint: 'The subjects of each class, and the sections that differ.' },
  { part: 'REPORT_SCHEMES', label: 'Report schemes', hint: 'Terms, exams and subjects. Exam dates and report cards are not copied.', feature: 'EXAMINATIONS' },
  { part: 'SCHEDULES', label: 'Bell schedule assignments', hint: 'Which schedule each class follows on each day.' },
  { part: 'CLASS_TEACHERS', label: 'Class teachers', hint: 'Only teachers still active.' },
  { part: 'TIMETABLE', label: 'Timetables', hint: 'Copied as drafts, never activated.', feature: 'TIMETABLE' },
  { part: 'HOLIDAYS_EVENTS', label: 'Calendar events and holidays', hint: 'Dates move by the year difference. Check moving holidays.', feature: 'CALENDAR', optIn: true },
];

/** The latest year starting before the target, else any other. */
export function defaultSource<Y extends { academicYearId: number; startDate: string }>(target: Y, years: Y[]): Y | undefined {
  const others = years.filter((y) => y.academicYearId !== target.academicYearId);
  return others.filter((y) => y.startDate < target.startDate).sort((a, b) => b.startDate.localeCompare(a.startDate))[0] ?? others[0];
}

// ---- which classes and sections a year runs
export interface SectionDraft { sectionId: number; sectionName: string; isActive: boolean; offered: boolean; capacity: string; masterCapacity: number | null; locked: string | null }
export interface ClassDraft { classId: number; className: string; isActive: boolean; offered: boolean; locked: string | null; sections: SectionDraft[] }

export function toClassDraft(c: OfferingClass): ClassDraft {
  const sections = c.sections.map((s) => {
    const why = [
      s.enrolments > 0 ? plural(s.enrolments, 'student enrolled', 'students enrolled') : '',
      s.hasClassTeacher ? 'it has a class teacher' : '',
      s.timetableEntries > 0 ? plural(s.timetableEntries, 'timetable slot') : '',
    ].filter(Boolean);
    return { sectionId: s.sectionId, sectionName: s.sectionName, isActive: s.isActive, offered: s.offered, capacity: s.maxStrength == null ? '' : String(s.maxStrength), masterCapacity: s.masterMaxStrength ?? null, locked: s.offered && why.length ? why.join(', ') : null };
  });
  const used = sections.find((s) => s.locked);
  const why = [c.hasFeeStructure ? 'it has a fee structure for this year' : '', used ? `section ${used.sectionName} is in use` : ''].filter(Boolean);
  return { classId: c.classId, className: c.className, isActive: c.isActive, offered: c.offered, locked: c.offered && why.length ? why.join(', ') : null, sections };
}
export const toDrafts = (o: YearOffering) => o.classes.map(toClassDraft);
/** Ticking a class offers its active sections; a class in use cannot be taken out. */
export function offerClass(c: ClassDraft, on: boolean): ClassDraft {
  if (!on && c.locked) return c;
  return { ...c, offered: on, sections: c.sections.map((s) => ({ ...s, offered: on && s.isActive })) };
}
export const badCapacity = (s: SectionDraft) => s.offered && s.capacity.trim() !== '' && !wholeIn(s.capacity, 1, 32767);
export const toOfferingRequest = (drafts: ClassDraft[]): OfferingRequest => ({
  classes: drafts.filter((c) => c.offered).map((c) => ({ classId: c.classId, sections: c.sections.filter((s) => s.offered).map((s) => ({ sectionId: s.sectionId, maxStrength: s.capacity.trim() === '' ? null : Number(s.capacity) })) })),
});

// ---- the subjects of one class in one year
export interface SubjectDraft { mapped: number[]; sections: { sectionId: number; sectionName: string; extra: number[]; notTaught: number[] }[] }
export const toSubjectDraft = (d: YearClassSubjects): SubjectDraft => ({
  mapped: d.subjects.filter((s) => s.mapped).map((s) => s.subjectId),
  sections: d.sections.map((s) => ({ sectionId: s.sectionId, sectionName: s.sectionName, extra: s.extraSubjectIds, notTaught: s.notTaughtSubjectIds })),
});
export const flip = (list: number[], id: number, on: boolean) => (on ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id));
/** An "also taught" subject the class now has, or a "not taught" one it no longer has, is dropped. */
export function toSubjectRequest(d: SubjectDraft): YearSubjectsRequest {
  const sorted = (l: number[]) => [...l].sort((a, b) => a - b);
  return {
    subjectIds: sorted(d.mapped),
    sections: d.sections
      .map((s) => ({ sectionId: s.sectionId, extraSubjectIds: sorted(s.extra.filter((id) => !d.mapped.includes(id))), notTaughtSubjectIds: sorted(s.notTaught.filter((id) => d.mapped.includes(id))) }))
      .filter((s) => s.extraSubjectIds.length + s.notTaughtSubjectIds.length > 0),
  };
}

// ---- bell schedules
export interface SlotForm { slotType: 'PERIOD' | 'BREAK'; periodNumber: string; label: string; startTime: string; endTime: string }
export function slotError(f: SlotForm): string | null {
  if (!f.startTime || !f.endTime) return 'Choose a start and an end time.';
  if (f.endTime <= f.startTime) return 'The end time must be after the start time.';
  if (f.slotType === 'PERIOD') return wholeIn(f.periodNumber, 1, 30) ? null : 'A period needs a number from 1 to 30.';
  return f.label.trim() ? null : 'A break needs a label, for example Lunch.';
}
export const toSlotRequest = (f: SlotForm): SlotRequest => ({ slotType: f.slotType, periodNumber: f.slotType === 'PERIOD' ? Number(f.periodNumber) : null, label: f.label.trim() || null, startTime: f.startTime, endTime: f.endTime });
export const slotName = (s: { slotType: string; periodNumber?: number | null; label?: string | null }) =>
  s.slotType === 'BREAK' ? (s.label ?? 'Break') : `Period ${s.periodNumber}${s.label ? ` (${s.label})` : ''}`;
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Two lines for the same class and day are refused. */
export const hasDuplicateLines = (rows: AssignmentRow[]) => new Set(rows.map((r) => `${r.classId}|${r.dayOfWeek}`)).size !== rows.length;

// ---- notification settings. The web's production build hides the extra parent push settings (environment.parentPushSettings); the app follows it.
export const PARENT_PUSH_SETTINGS: boolean = false;
export type NotificationForm = Record<
  'feeReminderSendTime' | 'feeReminderGraceDays' | 'absentAlertSendTime' | 'feeDueAlertDay' | 'feeDueAlertSendTime' | 'feeReminderTime2' | 'feeReminderTime3' | 'feeDueSoonDays' | 'feeOverdueMaxDays',
  string
> & Record<'feeReminderEnabled' | 'absentAlertEnabled' | 'feeDueAlertEnabled' | 'absentPushEnabled' | 'noticePushEnabled', boolean>;
export const toNotificationForm = (s: NotificationSettings): NotificationForm => ({
  feeReminderEnabled: s.feeReminderEnabled, feeReminderSendTime: s.feeReminderSendTime, feeReminderGraceDays: String(s.feeReminderGraceDays),
  absentAlertEnabled: s.absentAlertEnabled, absentAlertSendTime: s.absentAlertSendTime, feeDueAlertEnabled: s.feeDueAlertEnabled, feeDueAlertDay: String(s.feeDueAlertDay),
  feeDueAlertSendTime: s.feeDueAlertSendTime, feeReminderTime2: s.feeReminderTime2 ?? '', feeReminderTime3: s.feeReminderTime3 ?? '', feeDueSoonDays: String(s.feeDueSoonDays),
  feeOverdueMaxDays: String(s.feeOverdueMaxDays ?? ''), absentPushEnabled: s.absentPushEnabled, noticePushEnabled: s.noticePushEnabled,
});
/** The first thing that stops a save, or null. Reminders go out between 07:00 and 21:00. */
export function notificationError(f: NotificationForm, saved: NotificationSettings, push = PARENT_PUSH_SETTINGS): string | null {
  const times = push ? [f.feeReminderSendTime, f.feeReminderTime2, f.feeReminderTime3] : [f.feeReminderSendTime];
  const before = push ? [saved.feeReminderSendTime, saved.feeReminderTime2 ?? '', saved.feeReminderTime3 ?? ''] : [saved.feeReminderSendTime];
  const switchedOn = f.feeReminderEnabled && !saved.feeReminderEnabled;
  const outside = (t: string) => t !== '' && (t < '07:00' || t > '21:00');
  if (times.some((t, i) => (switchedOn || t !== before[i]) && outside(t))) return 'Choose a reminder time between 07:00 and 21:00.';
  if (!wholeIn(f.feeReminderGraceDays, 0, 30)) return 'The grace period must be between 0 and 30 days.';
  if (!wholeIn(f.feeDueAlertDay, 1, 28)) return 'Enter a day of the month from 1 to 28.';
  if (!push) return null;
  const set = times.filter((t) => t !== '');
  if ((switchedOn || times.some((t, i) => t !== before[i])) && new Set(set).size !== set.length) return 'The reminder times must all be different.';
  if (!wholeIn(f.feeDueSoonDays, 0, 30)) return 'Due soon: enter a whole number of days, from 0 to 30.';
  if (f.feeOverdueMaxDays.trim() && !wholeIn(f.feeOverdueMaxDays, 1, 365)) return 'Stop after: enter 1 to 365 days, or leave it empty.';
  if (f.absentPushEnabled && (!saved.absentPushEnabled || f.absentAlertSendTime !== saved.absentAlertSendTime) && outside(f.absentAlertSendTime))
    return 'With absence app notifications on, choose a time between 07:00 and 21:00.';
  return null;
}
export const toNotificationRequest = (f: NotificationForm, push = PARENT_PUSH_SETTINGS): NotificationRequest => ({
  feeReminderEnabled: f.feeReminderEnabled, feeReminderSendTime: f.feeReminderSendTime, feeReminderGraceDays: Number(f.feeReminderGraceDays),
  absentAlertEnabled: f.absentAlertEnabled, absentAlertSendTime: f.absentAlertSendTime, feeDueAlertEnabled: f.feeDueAlertEnabled, feeDueAlertDay: Number(f.feeDueAlertDay), feeDueAlertSendTime: f.feeDueAlertSendTime,
  ...(push ? { feeReminderTime2: f.feeReminderTime2, feeReminderTime3: f.feeReminderTime3, feeDueSoonDays: Number(f.feeDueSoonDays), feeOverdueMaxDays: Number(f.feeOverdueMaxDays), absentPushEnabled: f.absentPushEnabled, noticePushEnabled: f.noticePushEnabled } : {}),
});
