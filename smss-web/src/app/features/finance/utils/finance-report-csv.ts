import { csvCell } from '../../fee-reports/models/fee-report.model';
import { FinanceCategoryTotal, FinanceSummary, FinanceTotals, LEDGER_TYPE_LABEL, SalaryRegister, VehicleEarnings, VehicleFigures, monthLabel } from '../models/finance.model';

/** Money stays a plain number a spreadsheet can add up (a negative one is not a formula); text goes through the same defusing as every other export. */
const cell = (v: string | number | null): string => (typeof v === 'number' ? v.toFixed(2) : csvCell(v ?? ''));
export const csv = (lines: (string | number | null)[][]): string => '﻿' + lines.map((l) => l.map(cell).join(',')).join('\r\n');

export function monthlyCsv(s: FinanceSummary): string {
  const line = (label: string, t: FinanceTotals): (string | number | null)[] => [label, t.fees, t.lateFees, t.feeTax, t.otherIncome, t.totalIncome, t.salaries, t.expenses, t.refunds, t.totalExpense, t.net];
  return csv([
    ['Month', 'Fees', 'Late fee', 'Tax on fees', 'Other income', 'Total income', 'Salaries', 'Expenses', 'Fee refunds', 'Total expense', 'Net cash movement'],
    ...(s.months ?? []).map((m) => line(monthLabel(m.month), m)),
    line(`Total ${s.label}`, s.totals),
  ]);
}

export function categoryCsv(rows: FinanceCategoryTotal[]): string {
  return csv([
    ['Direction', 'Type', 'Category', 'Entries', 'Amount'],
    ...rows.map((c) => [c.direction === 'IN' ? 'Money in' : 'Money out', LEDGER_TYPE_LABEL[c.sourceType], c.categoryName, String(c.count), c.amount]),
  ]);
}

export function salaryRegisterCsv(r: SalaryRegister): string {
  return csv([
    ['Paid on', 'Voucher', 'Employee ID', 'Employee', 'Designation', 'Salary month', 'Monthly salary', 'Paid', 'Mode', 'Reference', 'Note'],
    ...r.rows.map((x) => [x.paymentDate, x.voucherNumber, x.employeeId, x.employeeName, x.designationName, monthLabel(`${x.year}-${String(x.month).padStart(2, '0')}-01`), x.salaryAmount, x.amount, x.paymentMode, x.reference ?? '', x.differenceNote ?? '']),
    ['Total', '', '', '', '', '', '', r.totalAmount, '', '', ''],
  ]);
}

export function vehicleEarningsCsv(r: VehicleEarnings): string {
  const figures = (t: VehicleFigures): (string | number)[] => [String(t.students), t.billed, t.collected, t.expenses, t.driverSalary, t.profit];
  const head = ['Students', 'Fees billed', 'Fees collected', 'Expenses', 'Driver salary', 'Profit'];
  return csv([
    ['Vehicle', ...head],
    ...r.rows.map((x) => [x.vehicleName, ...figures(x)]),
    [`Total ${r.label}`, ...figures(r.total)],
    ...(r.months.length > 1 ? [[''], ['Month', ...head], ...r.months.map((m) => [monthLabel(m.month), ...figures(m)])] : []),
  ]);
}

export function downloadCsv(content: string, name: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.csv`.replace(/[^\w.-]+/g, '_');
  a.click();
  URL.revokeObjectURL(url);
}
