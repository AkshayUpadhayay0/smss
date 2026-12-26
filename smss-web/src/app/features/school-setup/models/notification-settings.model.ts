/** Mirrors NotificationSettingsDto. With no saved row the server returns the defaults (reminders off, 09:00, 0 grace days). */
export interface NotificationSettings {
  feeReminderEnabled: boolean;
  /** HH:mm, India time. */
  feeReminderSendTime: string;
  feeReminderGraceDays: number;
  /** yyyy-MM-dd of the last daily run, or null. */
  lastFeeReminderRunDate: string | null;
  /** Parent notice: a WhatsApp message to the primary guardian of a student marked absent today. Off by default. */
  absentAlertEnabled: boolean;
  /** HH:mm, India time (default 11:00). */
  absentAlertSendTime: string;
  lastAbsentAlertRunDate: string | null;
  /** Parent notice: a WhatsApp message to the primary guardian of a student with an unpaid installment due this month. Off by default. */
  feeDueAlertEnabled: boolean;
  /** Day of the month, 1 to 28. */
  feeDueAlertDay: number;
  /** HH:mm, India time (default 10:00). */
  feeDueAlertSendTime: string;
  /** yyyy-MM-dd (the first of the month) of the last finished monthly run, or null. */
  lastFeeDueAlertRunMonth: string | null;
  /** HH:mm, India time; null = no 2nd / 3rd fee reminder of the day. */
  feeReminderTime2: string | null;
  feeReminderTime3: string | null;
  /** Days before the due date from which one "due soon" notification a day goes out; 0 = none. */
  feeDueSoonDays: number;
  /** Most days overdue reminders go on after the latest missed due date; null = no limit. */
  feeOverdueMaxDays: number | null;
  /** App notification to the primary guardian of a student marked absent (at absentAlertSendTime). Off by default. */
  absentPushEnabled: boolean;
  /** App notification when a school notice is published. Off by default. */
  noticePushEnabled: boolean;
}

/** Mirrors NotificationSettingsRequest. */
export interface NotificationSettingsRequest {
  feeReminderEnabled: boolean;
  feeReminderSendTime: string;
  feeReminderGraceDays: number;
  absentAlertEnabled: boolean;
  absentAlertSendTime: string;
  feeDueAlertEnabled: boolean;
  feeDueAlertDay: number;
  feeDueAlertSendTime: string;
  /** "" = no 2nd / 3rd reminder. */
  feeReminderTime2?: string;
  feeReminderTime3?: string;
  feeDueSoonDays?: number;
  /** 0 = no limit. */
  feeOverdueMaxDays?: number;
  absentPushEnabled?: boolean;
  noticePushEnabled?: boolean;
}

/** Mirrors FeeReminderPreviewDto: the dry run of today's reminders (it sends and writes nothing). */
export interface FeeReminderPreview {
  date: string;
  graceDays: number;
  parentsToRemind: number;
  studentsToRemind: number;
  withDevice: number;
  withoutDevice: number;
}

/** The server's own limits (NotificationRules): the send time is 24-hour HH:mm, the grace period 0..30 whole days. */
export const MAX_GRACE_DAYS = 30;
/** The fee-due notice day: 1..28 (every month has these days). */
export const MAX_FEE_DUE_DAY = 28;
export const MAX_DUE_SOON_DAYS = 30;
export const MAX_OVERDUE_DAYS = 365;
/** Quiet hours: app notifications may only be timed between these (India time, both allowed). HH:mm strings compare correctly. */
export const EARLIEST_PUSH = '07:00';
export const LATEST_PUSH = '21:00';
export const SEND_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
