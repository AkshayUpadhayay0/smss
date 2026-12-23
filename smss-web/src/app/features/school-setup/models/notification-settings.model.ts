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
}

/** Mirrors FeeReminderPreviewDto: the dry run of today's reminders (it sends and writes nothing). */
export interface FeeReminderPreview {
  date: string;
  graceDays: number;
  studentsToRemind: number;
  withDevice: number;
  withoutDevice: number;
}

/** The server's own limits (NotificationRules): the send time is 24-hour HH:mm, the grace period 0..30 whole days. */
export const MAX_GRACE_DAYS = 30;
/** The fee-due notice day: 1..28 (every month has these days). */
export const MAX_FEE_DUE_DAY = 28;
export const SEND_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
