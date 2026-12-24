/** Counts only: the API sends no number, name or message text. One message is counted once, by its latest attempt. */
export interface WhatsAppUsageCounts {
  sent: number;
  delivered: number;
  read: number;
  failed: number;
}

export interface WhatsAppUsagePurpose extends WhatsAppUsageCounts {
  purpose: string;
}

export interface WhatsAppUsagePeriod extends WhatsAppUsageCounts {
  byPurpose: WhatsAppUsagePurpose[];
}

export interface WhatsAppUsage {
  sendingEnabled: boolean;
  thisMonthStart: string;
  lastMonthStart: string;
  thisMonth: WhatsAppUsagePeriod;
  lastMonth: WhatsAppUsagePeriod;
  allTime: WhatsAppUsagePeriod;
}

const PURPOSE_LABELS: Record<string, string> = {
  SET_PASSWORD: 'Parent account set-up',
  RESET_PASSWORD: 'Password reset',
  CHILD_ADDED: 'Child added to an account',
  STUDENT_LOGIN: 'Student login',
  SCHOOL_REGISTERED: 'School welcome',
  STUDENT_ADMITTED: 'Admission confirmed',
  ABSENT_ALERT: 'Absence notice',
  FEE_DUE_ALERT: 'Fee due reminder',
};

/** A code this build does not know is shown as it is, never dropped. */
export const purposeLabel = (code: string): string => PURPOSE_LABELS[code] ?? code;
