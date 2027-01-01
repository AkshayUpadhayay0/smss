// Pure rules of the students and staff screens (unit-tested). The server checks everything again.
import type { FeeItemSelection, FeePreview, GuardianRequest, LinkedGuardian, LoginState } from '../../../api/adminPeople';
import type { Ymd } from '../../../lib/dates';

export const blankToNull = (v: string): string | null => v.trim() || null;
const MOBILE = /^[6-9]\d{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const mobileProblem = (v: string): string | null => (!v.trim() || MOBILE.test(v.trim()) ? null : 'Enter a valid 10-digit mobile number.');
export const emailProblem = (v: string): string | null => (!v.trim() || EMAIL.test(v.trim()) ? null : 'Enter a valid email address.');

/** A WhatsApp number carries its country code: digits, optionally with a leading +. */
export const whatsAppProblem = (v: string): string | null => (!v.trim() || /^\+?\d{10,15}$/.test(v.replace(/[\s-]/g, '')) ? null : 'Enter the WhatsApp number with its country code.');

export function loginStateText(r: LoginState): 'No login' | 'Waiting for password' | 'Active' | 'Inactive' {
  if (!r.hasLogin) return 'No login';
  if (!r.isActive) return 'Inactive';
  return r.passwordSet ? 'Active' : 'Waiting for password';
}

export interface GuardianForm {
  name: string;
  relationship: string | null;
  mobile: string;
  whatsApp: string;
  whatsAppSame: boolean;
  email: string;
  consent: boolean;
  /** Parents already on record (of a brother or sister); `primaryId` null = the person typed here is the primary guardian. */
  picks: LinkedGuardian[];
  primaryId: number | null;
}

export const emptyGuardian: GuardianForm = { name: '', relationship: null, mobile: '', whatsApp: '', whatsAppSame: false, email: '', consent: false, picks: [], primaryId: null };

export const primaryOf = (g: GuardianForm) => g.picks.find((p) => p.guardianId === g.primaryId) ?? null;

export function guardianProblem(g: GuardianForm): string | null {
  const p = primaryOf(g);
  if (!p && !g.name.trim()) return 'Enter the guardian’s name.';
  if (!g.relationship) return 'Choose the guardian’s relationship.';
  if (!p && !g.mobile.trim()) return 'Enter the guardian’s mobile number.';
  if (!p && mobileProblem(g.mobile)) return mobileProblem(g.mobile);
  if ((!p || !p.hasWhatsApp) && !g.whatsAppSame && whatsAppProblem(g.whatsApp)) return whatsAppProblem(g.whatsApp);
  if (!p || !p.hasEmail) {
    if (!g.email.trim()) return 'Enter the guardian’s email.';
    if (emailProblem(g.email)) return emailProblem(g.email);
  }
  if (!p?.consentGivenAt && !g.consent) return 'Tick the parent’s consent to be contacted.';
  return null;
}

/** As the web sends it: fields the linked record already holds are not sent again. */
export function guardianRequest(g: GuardianForm): GuardianRequest {
  const p = primaryOf(g);
  const needsWhatsApp = !p || !p.hasWhatsApp;
  const extras = g.picks.filter((x) => x.guardianId !== g.primaryId).map((x) => ({ guardianId: x.guardianId, relationship: x.relationship }));
  return {
    guardianName: p ? p.name : g.name.trim(),
    guardianRelationship: g.relationship ?? '',
    guardianMobileNumber: p ? '' : g.mobile.trim(),
    guardianEmail: !p || !p.hasEmail ? blankToNull(g.email) : null,
    guardianWhatsAppNumber: needsWhatsApp && !g.whatsAppSame ? blankToNull(g.whatsApp) : null,
    guardianWhatsAppSameAsMobile: needsWhatsApp && g.whatsAppSame,
    guardianConsent: g.consent || !!p?.consentGivenAt,
    ...(p ? { existingGuardianId: p.guardianId } : {}),
    ...(extras.length ? { additionalGuardians: extras } : {}),
  };
}

export interface FeeChoice {
  /** Optional heads that are ticked, and the plan chosen per head. */
  included: Record<number, boolean>;
  plans: Record<number, string>;
}

export function feeRows(preview: FeePreview, choice: FeeChoice) {
  return preview.lines.map((line) => {
    const plan = line.allowedPlans.find((p) => p.code === (choice.plans[line.feeTypeId] ?? 'NONE')) ?? line.allowedPlans[0];
    const applies = !line.isOptional || choice.included[line.feeTypeId] === true;
    return { line, plan: plan?.code ?? 'NONE', applies, payable: plan?.remainingAmount ?? line.amount * line.periodsPerYear, backdated: plan?.backdatedInstallments ?? 0, backdatedAmount: plan?.backdatedAmount ?? 0 };
  });
}

export function feeSelections(preview: FeePreview | undefined, choice: FeeChoice): FeeItemSelection[] | null {
  if (!preview?.lines.length) return null;
  return feeRows(preview, choice).map((r) => ({ feeTypeId: r.line.feeTypeId, installmentPlan: r.plan, isApplicable: r.applies }));
}

/** An employee must be 18 on the day. */
export function adultProblem(dob: Ymd, today: Ymd): string | null {
  if (dob >= today) return 'Date of birth must be in the past.';
  const cutoff = `${Number(today.slice(0, 4)) - 18}${today.slice(4)}`;
  return dob > cutoff ? 'Employee must be at least 18 years old.' : null;
}
