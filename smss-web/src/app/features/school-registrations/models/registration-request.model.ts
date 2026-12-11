import { TableColumn } from '../../../shared/components';

/** APPROVING is the short hold while the school is being created; it is listed with the waiting ones. */
export type RegistrationStatus = 'PENDING' | 'APPROVING' | 'APPROVED' | 'REJECTED';

export const STATUS_LABEL: Record<RegistrationStatus, string> = { PENDING: 'Waiting', APPROVING: 'Being approved', APPROVED: 'Approved', REJECTED: 'Rejected' };

export const statusTone: NonNullable<TableColumn<Record<string, unknown>>['tone']> = (value) =>
  value === STATUS_LABEL.APPROVED ? 'green' : value === STATUS_LABEL.REJECTED ? 'red' : 'yellow';

export interface RegistrationListItem {
  requestId: number;
  status: RegistrationStatus;
  schoolName: string;
  schoolCode: string;
  contactName: string;
  contactEmail: string;
  contactMobile: string;
  createdAt: string;
  /** What to check before approving, in the server's words. */
  warnings: string[];
}

export interface RegistrationDetail extends RegistrationListItem {
  academicStartYear: number;
  schoolMobile: string | null;
  whatsAppNumber: string;
  contactType: string;
  emailVerifiedAt: string | null;
  ipAddress: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  rejectReason: string | null;
  createdSchoolId: string | null;
}

export interface RegistrationListResult {
  items: RegistrationListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RegistrationQuery {
  status: '' | 'PENDING' | 'APPROVED' | 'REJECTED';
  search: string;
  page: number;
  pageSize: number;
}

export const MAX_REJECT_REASON = 500;
