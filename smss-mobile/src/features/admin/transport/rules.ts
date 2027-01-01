import type { DriverAreaTimes, Expiry, TransportRequest, StudentTransport } from '../../../api/adminTransport';

export function expiryText(status: Expiry, daysLeft: number | null): string {
  if (status === 'EXPIRED') return 'Expired';
  if (status === 'EXPIRING') return daysLeft === 0 ? 'Expires today' : `Expiring in ${daysLeft ?? '?'} ${daysLeft === 1 ? 'day' : 'days'}`;
  return status === 'OK' ? 'OK' : 'Not set';
}

/** Same as the server: spaces removed, upper case. */
export const plate = (v: string) => v.replace(/\s+/g, '').toUpperCase();
export const PLATE = /^[A-Z0-9-]{4,20}$/;
export const LICENCE = /^[A-Z0-9/-]{5,30}$/;
export const MOBILE = /^[6-9]\d{9}$/;

export function areaTimesProblem(areas: readonly DriverAreaTimes[]): string | null {
  return areas.some((a) => a.morningPickupTime && a.afternoonDropTime && a.morningPickupTime >= a.afternoonDropTime) ? 'The pickup time must be earlier than the drop time.' : null;
}

/** What the student transport form asks for, or null when nothing would change. */
export function transportRequest(current: StudentTransport['assignment'], form: { areaId: number; startDate?: string; override: boolean; amount: number | null; reason: string }): TransportRequest | null {
  const request: TransportRequest = { areaId: form.areaId };
  let changed = !current || current.areaId !== form.areaId;
  if (!current) request.startDate = form.startDate;
  if (form.override) {
    request.overrideAmount = form.amount!;
    request.overrideReason = form.reason.trim();
    if (current?.overrideAmount !== form.amount || (current?.overrideReason ?? '') !== form.reason.trim()) changed = true;
  } else if (current?.overrideAmount != null && current.areaId === form.areaId) {
    request.clearOverride = true;
    changed = true;
  }
  return changed ? request : null;
}

export const clampDay = (day: string, start?: string, end?: string) => (start && day < start ? start : end && day > end ? end : day);
