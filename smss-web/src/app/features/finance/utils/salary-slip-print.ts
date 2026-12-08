import { formatInr } from '../../../core/utils/currency';
import { SalarySlip, monthLabel } from '../models/finance.model';

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A calendar date (yyyy-MM-dd), written without any time-zone shift. */
const longDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

export const salaryMonth = (s: Pick<SalarySlip, 'month' | 'year'>): string => monthLabel(`${s.year}-${String(s.month).padStart(2, '0')}-01`);

/** The salary slip as a standalone printable page. Every value is escaped: names and notes are typed by people. */
export function salarySlipHtml(s: SalarySlip): string {
  const contact = [s.schoolPhone, s.schoolEmail].filter(Boolean).join(' · ');
  const field = (label: string, value: string) => `<div><span>${label}</span><br><strong>${escapeHtml(value)}</strong></div>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Salary slip ${escapeHtml(s.voucherNumber)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #1c1b29; margin: 32px; }
  .head { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #7c5cfc; padding-bottom: 12px; }
  h1 { margin: 0; font-size: 20px; } h2 { margin: 0 0 4px; font-size: 14px; letter-spacing: .06em; text-transform: uppercase; color: #5a38d6; }
  .muted { color: #6b6a7b; font-size: 12px; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin: 16px 0; font-size: 13px; }
  .meta span { color: #6b6a7b; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td { padding: 8px 6px; border-bottom: 1px solid #eceef4; }
  .num { text-align: right; }
  .total td { border-top: 2px solid #1c1b29; border-bottom: 0; font-size: 15px; font-weight: 700; }
  .foot { margin-top: 48px; display: flex; justify-content: space-between; font-size: 12px; color: #6b6a7b; }
  @media print { body { margin: 12mm; } }
</style></head>
<body>
  <div class="head">
    <div>
      <h1>${escapeHtml(s.schoolName)}</h1>
      ${s.schoolAddress ? `<div class="muted">${escapeHtml(s.schoolAddress)}</div>` : ''}
      ${contact ? `<div class="muted">${escapeHtml(contact)}</div>` : ''}
    </div>
    <div style="text-align:right">
      <h2>Salary slip</h2>
      <div><strong>${escapeHtml(salaryMonth(s))}</strong></div>
      <div class="muted">${escapeHtml(s.voucherNumber)}</div>
    </div>
  </div>
  <div class="meta">
    ${field('Employee', s.employeeName)}
    ${field('Employee ID', s.employeeId)}
    ${field('Designation', s.designationName)}
    ${field('Date of joining', longDate(s.dateOfJoining))}
    ${field('Paid on', longDate(s.paymentDate))}
    ${field('Payment mode', s.paymentMode + (s.reference ? ` (${s.reference})` : ''))}
  </div>
  <table>
    <tbody>
      <tr><td>Monthly salary</td><td class="num">${escapeHtml(formatInr(s.salaryAmount))}</td></tr>
      <tr class="total"><td>Amount paid</td><td class="num">${escapeHtml(formatInr(s.amount))}</td></tr>
    </tbody>
  </table>
  ${s.differenceNote ? `<p class="muted">Note: ${escapeHtml(s.differenceNote)}</p>` : ''}
  <div class="foot"><span>This is a computer generated salary slip.</span><span>Authorised signatory ____________________</span></div>
</body></html>`;
}

/** Opens the slip in its own window and brings up the print dialog (which also offers "Save as PDF"). False if the browser blocked the window. */
export function printSalarySlip(s: SalarySlip): boolean {
  const w = window.open('', '_blank', 'width=820,height=900');
  if (!w) return false;
  w.document.open();
  w.document.write(salarySlipHtml(s));
  w.document.close();
  w.focus();
  // print once: whichever comes first, the load event or the fallback timer (some browsers finish loading before onload is set)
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
