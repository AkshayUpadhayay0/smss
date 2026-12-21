import { AdmissionDetail, GUARDIAN_RELATIONSHIPS, STATUS_META, formatDate } from '../models/admission.model';

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const guardianLabel = (value: string | null | undefined): string => GUARDIAN_RELATIONSHIPS.find((g) => g.value === value)?.label ?? value ?? '';

/**
 * The application acknowledgement slip: a standalone printable page handed to the parent when an application is received.
 * Only what staff already see on the application. The Aadhaar number (even masked) is NOT printed, and the slip says in words
 * that it is a receipt of the application, not an admission. Every value is escaped: names and remarks are typed by people.
 */
export function admissionSlipHtml(a: AdmissionDetail, schoolName: string): string {
  const status = STATUS_META[a.statusName]?.label ?? a.statusName;
  const applicant = [a.applicantFirstName, a.applicantMiddleName, a.applicantLastName].filter((p) => !!p && String(p).trim()).join(' ') || a.applicantFullName;
  const guardian = [a.guardianName, a.guardianRelationship ? `(${guardianLabel(a.guardianRelationship)})` : ''].filter(Boolean).join(' ');
  const notice =
    a.statusName === 'ADMITTED'
      ? 'This application has been confirmed and the student admitted.'
      : a.statusName === 'REJECTED' || a.statusName === 'CANCELLED'
        ? `This application is now marked "${escapeHtml(status)}".`
        : 'This slip only acknowledges that your application was received. It is not a confirmation of admission; the school will contact you.';
  const cell = (label: string, value: unknown) => `<div><span>${escapeHtml(label)}</span><br><strong>${escapeHtml(value || '—')}</strong></div>`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Application ${escapeHtml(a.applicationNumber)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #1c1b29; margin: 32px; max-width: 760px; }
  .head { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #7c5cfc; padding-bottom: 12px; }
  h1 { margin: 0; font-size: 20px; } h2 { margin: 0 0 4px; font-size: 14px; letter-spacing: .06em; text-transform: uppercase; color: #5a38d6; }
  .muted { color: #6b6a7b; font-size: 12px; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 24px; margin: 20px 0; font-size: 13px; }
  .meta span { color: #6b6a7b; font-size: 12px; }
  .notice { margin-top: 20px; padding: 10px 14px; border: 1px solid #d5d8e2; border-radius: 8px; font-size: 13px; }
  .sign { margin-top: 56px; display: flex; justify-content: space-between; font-size: 12px; color: #6b6a7b; }
  .sign div { border-top: 1px solid #1c1b29; padding-top: 6px; width: 40%; }
  @media print { body { margin: 12mm; } }
</style></head>
<body>
  <div class="head">
    <div><h1>${escapeHtml(schoolName || 'School')}</h1></div>
    <div style="text-align:right">
      <h2>Application acknowledgement</h2>
      <div><strong>${escapeHtml(a.applicationNumber)}</strong></div>
      <div class="muted">Received on ${escapeHtml(formatDate(a.applicationDate))}</div>
    </div>
  </div>
  <div class="meta">
    ${cell('Applicant', applicant)}
    ${cell('Date of birth', formatDate(a.dateOfBirth))}
    ${cell('Applying for class', a.appliedClassName)}
    ${cell('Academic year', a.academicYearName)}
    ${cell('Admission type', a.admissionTypeName)}
    ${cell('Status', status)}
    ${cell('Parent / guardian', guardian)}
    ${cell('Guardian mobile', a.guardianMobileNumber)}
  </div>
  <div class="notice">${notice}</div>
  <div class="sign"><div>Received by (school)</div><div>Parent / guardian</div></div>
</body></html>`;
}

/** Opens the slip in its own window and brings up the print dialog (which also offers "Save as PDF"). False if the browser blocked the window. */
export function printAdmissionSlip(html: string): boolean {
  const w = window.open('', '_blank', 'width=820,height=900');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  let printed = false;
  const go = () => {
    if (printed) return;
    printed = true;
    try {
      w.print();
    } catch {
      /* the window was closed */
    }
  };
  w.onload = go;
  setTimeout(go, 400);
  return true;
}
