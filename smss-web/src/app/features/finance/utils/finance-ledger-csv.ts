import { CashBook, LEDGER_TYPE_LABEL, LedgerLine, LedgerPage, MONTH_NAMES, PayrollMonth, SalaryPayment, TransferDirection } from '../models/finance.model';
import { csv } from './finance-report-csv';

// CSV of the transactions list, the cash book and a payroll month, built from what the screen's own endpoint returned (so the same roles and the same school).
// A voided amount has its own column: adding up In, Out or Paid in a spreadsheet gives the screen's totals.

const TRANSFER: Record<TransferDirection, string> = { CASH_TO_BANK: 'Deposited to bank', BANK_TO_CASH: 'Withdrawn from bank' };
type Row = (string | number | null)[];

const LEDGER_HEAD: Row = ['Date', 'Voucher / receipt', 'Type', 'Category', 'Party', 'Description', 'Mode', 'Reference', 'In', 'Out', 'Voided amount', 'Void reason', 'Recorded by'];

function ledgerRow(l: LedgerLine): Row {
  const live = l.status !== 'Voided';
  return [
    l.date, l.voucherNumber, LEDGER_TYPE_LABEL[l.sourceType], l.categoryName, l.party ?? '', l.description ?? '', l.paymentMode, l.reference ?? '',
    live && l.direction === 'IN' ? l.amount : '', live && l.direction === 'OUT' ? l.amount : '', live ? '' : l.amount, l.voidReason ?? '', l.recordedByName ?? '',
  ];
}

/** `page` holds every line of the filtered list (see SchoolFinanceService.allTransactions). */
export function transactionsCsv(page: LedgerPage): string {
  return csv([LEDGER_HEAD, ...page.items.map(ledgerRow), ['Total', '', '', '', '', '', '', '', page.moneyIn, page.moneyOut, '', '', '']]);
}

export function cashBookCsv(book: CashBook): string {
  const transfers = book.transfers.map((t): Row => {
    const live = t.status !== 'Voided';
    return [
      t.date, t.voucherNumber, TRANSFER[t.direction], '', '', t.note ?? '', 'Cash', t.reference ?? '',
      live && t.direction === 'BANK_TO_CASH' ? t.amount : '', live && t.direction === 'CASH_TO_BANK' ? t.amount : '', live ? '' : t.amount, t.voidReason ?? '', t.recordedByName ?? '',
    ];
  });
  return csv([
    ['Cash book', book.date],
    ['Opening balance', book.openingBalance ?? 'Not available'],
    ['Cash received', book.cashReceived],
    ['Cash paid', book.cashPaid],
    ['Deposited to bank', book.deposited],
    ['Withdrawn from bank', book.withdrawn],
    ['Closing balance', book.closingBalance ?? 'Not available'],
    [],
    LEDGER_HEAD,
    ...book.entries.map(ledgerRow),
    ...transfers,
  ]);
}

export function payrollCsv(payroll: PayrollMonth): string {
  const period = `${MONTH_NAMES[payroll.month - 1]} ${payroll.year}`;
  const paid = (p: SalaryPayment | null | undefined): Row => (p ? [p.paymentDate, p.voucherNumber, p.paymentMode, p.reference ?? ''] : ['', '', '', '']);
  const status = { Paid: 'Paid', Unpaid: 'Unpaid', NotSet: 'Salary not set', Blocked: 'Blocked' } as const;
  return csv([
    ['Salary month', 'Employee ID', 'Employee', 'Designation', 'Status', 'Salary', 'Paid', 'Voided amount', 'Paid on', 'Voucher', 'Mode', 'Reference', 'Note'],
    ...payroll.rows.flatMap((r): Row[] => [
      [period, r.employeeId, r.employeeName, r.designationName, status[r.status], r.salaryAmount ?? '', r.payment?.amount ?? '', '', ...paid(r.payment), r.payment?.differenceNote ?? r.blockedReason ?? ''],
      ...r.voidedPayments.map((v): Row => [period, r.employeeId, r.employeeName, r.designationName, 'Voided', '', '', v.amount, ...paid(v), v.voidReason ?? '']),
    ]),
    ['Total', '', '', '', '', '', payroll.paidAmount, '', '', '', '', '', ''],
  ]);
}
