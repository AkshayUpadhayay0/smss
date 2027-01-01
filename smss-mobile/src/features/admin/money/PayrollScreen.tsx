import { useCallback, useState } from 'react';
import { Share, View } from 'react-native';
import * as money from '../../../api/adminMoney';
import type { PayrollRow, SalarySlip } from '../../../api/adminMoney';
import { messageOf } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull, formatMonthYear, monthKey, parts, shiftMonth } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { Line, unsure, UnsureNote, VoidAction } from './parts';
import { amountOf, toPaise } from './rules';

interface PayLine {
  row: PayrollRow;
  amount: string;
  note: string;
}

function PayForm({ picked, month, year, today, done }: { picked: PayrollRow[]; month: number; year: number; today: string; done: (message?: string) => void }) {
  const [lines, setLines] = useState<PayLine[]>(() => picked.map((row) => ({ row, amount: row.salaryAmount ? String(row.salaryAmount) : '', note: '' })));
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<string | null>(null);
  const [reference, setReference] = useState('');
  const patch = (id: string, next: Partial<PayLine>) => setLines((all) => all.map((l) => (l.row.employeeId === id ? { ...l, ...next } : l)));
  const differs = (l: PayLine) => amountOf(l.amount) !== null && toPaise(l.amount) !== toPaise(l.row.salaryAmount ?? 0);
  const problem = !mode ? 'Choose a payment mode.' : lines.some((l) => amountOf(l.amount) === null) ? 'Enter an amount greater than zero.' : lines.some((l) => differs(l) && !l.note.trim()) ? 'Say why the amount is different.' : null;
  const total = lines.reduce((s, l) => s + (amountOf(l.amount) ?? 0), 0);

  const save = useAdminAction(async () => {
    const header = { month, year, paymentDate: date, paymentMode: mode!, reference: reference.trim() || null };
    const items = lines.map((l) => ({ employeeId: l.row.employeeId, amount: amountOf(l.amount)!, differenceNote: l.note.trim() || null }));
    if (items.length === 1) {
      await money.paySalary(header, items[0]);
      return 'Salary marked paid.';
    }
    const r = await money.paySalaries(header, items);
    const failed = r.results.filter((x) => !x.paid).map((x) => `${lines.find((l) => l.row.employeeId === x.employeeId)?.row.employeeName ?? x.employeeId}: ${x.message}`);
    return [`${r.paidCount} marked paid.`, ...(failed.length ? [`Not paid: ${failed.join('; ')}`] : [])].join(' ');
  });
  const unknown = unsure(save.error);

  return (
    <>
      <Panel style={{ gap: 10 }}>
        <DateField label="Payment date" value={date} initial={today} max={today} onChange={setDate} />
        <Select label="Payment mode" value={mode} onChange={setMode} options={['Cash', 'UPI', 'Bank Transfer', 'Cheque'].map((m) => ({ value: m, label: m }))} />
        <Input label="Reference (optional)" maxLength={100} value={reference} onChangeText={setReference} />
      </Panel>
      {lines.map((l) => (
        <Panel key={l.row.employeeId} style={{ gap: 8 }}>
          <Text variant="body" weight="bold" color={palette.ink}>
            {l.row.employeeName}
          </Text>
          <Muted>{[`Salary ${inr(l.row.salaryAmount ?? 0)}`, ...l.row.notices].join(' · ')}</Muted>
          <Input label="Amount (₹)" keyboardType="decimal-pad" value={l.amount} onChangeText={(amount) => patch(l.row.employeeId, { amount })} />
          {differs(l) ? <Input label="Why is the amount different?" maxLength={500} value={l.note} onChangeText={(note) => patch(l.row.employeeId, { note })} /> : null}
        </Panel>
      ))}
      {unknown ? <UnsureNote what="the payroll list" /> : <ErrorLine error={save.error} />}
      {problem ? <Text variant="small">{problem}</Text> : null}
      <Button
        title={lines.length > 1 ? `Mark ${lines.length} paid` : 'Mark paid'}
        disabled={!!problem || unknown}
        loading={save.isPending}
        onPress={() => confirm('Record salary payment?', `${inr(total)} by ${mode} for ${formatMonthYear(year, month)}.`, 'Record', () => save.mutate(undefined, { onSuccess: done }))}
      />
      <Button title={unknown ? 'Back to payroll' : 'Cancel'} variant="ghost" onPress={() => done()} />
    </>
  );
}

const slipText = (s: SalarySlip) =>
  [
    s.schoolName,
    `Salary slip ${s.voucherNumber} · ${formatMonthYear(s.year, s.month)}`,
    `${s.employeeName} (${s.employeeId}) · ${s.designationName}`,
    `Salary: ${inr(s.salaryAmount)}`,
    `Paid: ${inr(s.amount)} on ${formatFull(s.paymentDate.slice(0, 10))} by ${s.paymentMode}`,
    s.differenceNote ? `Note: ${s.differenceNote}` : '',
    s.reference ? `Reference: ${s.reference}` : '',
  ]
    .filter(Boolean)
    .join('\n');

export function AdminPayroll() {
  const today = useSchoolAdminDashboard().data?.today;
  const [month, setMonth] = useState<{ year: number; month: number } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [paying, setPaying] = useState<PayrollRow[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const close = useCallback((message?: string) => {
    setPaying(null);
    setPicked([]);
    setNote(message ?? null);
  }, []);
  useCloseOnBack(!!paying, close);
  const now = today ? parts(today) : null;
  const shown = month ?? (now ? { year: now.year, month: now.month } : null);
  const list = useLookup(['payroll', shown?.year, shown?.month], () => money.getPayroll(shown!.month, shown!.year), !!shown);
  const d = list.data;
  const payable = (d?.rows ?? []).filter((r) => r.status === 'Unpaid' && r.canPay);

  async function share(id: number) {
    setError(null);
    try {
      await Share.share({ message: slipText(await money.getSalarySlip(id)) });
    } catch (e) {
      setError(messageOf(e));
    }
  }

  function move(by: number) {
    setMonth(shiftMonth(shown!.year, shown!.month, by));
    setPicked([]);
    setNote(null);
  }

  return (
    <AppScreen header={<PageHeader back title="Payroll" subtitle={shown ? formatMonthYear(shown.year, shown.month) : null} />} onRefresh={paying ? undefined : () => void list.refetch()}>
      {paying && shown && today ? (
        <PayForm picked={paying} month={shown.month} year={shown.year} today={today} done={close} />
      ) : shown && now ? (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <LinkButton title="‹ Previous" onPress={() => move(-1)} />
            <LinkButton title="Next ›" disabled={monthKey(shown.year, shown.month) >= monthKey(now.year, now.month)} onPress={() => move(1)} />
          </View>
          {note ? <Muted>{note}</Muted> : null}
          <ErrorLine error={error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={d?.rows.length === 0 ? { title: 'No employees', icon: 'users' } : null}>
            {d ? (
              <>
                <Panel style={{ gap: 6 }}>
                  <Line label={`Paid (${d.paidCount})`} value={inr(d.paidAmount)} />
                  <Line label={`Unpaid (${d.unpaidCount})`} value={inr(d.unpaidAmount)} strong />
                  {d.salaryNotSetCount ? <Muted>{d.salaryNotSetCount} without a salary. Set it from the employee’s page.</Muted> : null}
                </Panel>
                {picked.length ? <Button title={`Pay ${picked.length} selected`} onPress={() => setPaying(payable.filter((r) => picked.includes(r.employeeId)))} /> : null}
                {d.rows.map((r) => (
                  <Panel key={r.employeeId} style={{ gap: 4 }}>
                    <Line label={r.employeeName} value={r.salaryAmount ? inr(r.salaryAmount) : 'Salary not set'} />
                    <Muted>{[r.designationName, r.status, r.blockedReason].filter(Boolean).join(' · ')}</Muted>
                    {r.status === 'Unpaid' && r.canPay ? <Toggle label="Select" value={picked.includes(r.employeeId)} onChange={(on) => setPicked(on ? [...picked, r.employeeId] : picked.filter((x) => x !== r.employeeId))} /> : null}
                    {r.payment ? (
                      <>
                        <Muted>
                          {inr(r.payment.amount)} paid {formatFull(r.payment.paymentDate.slice(0, 10))} · {r.payment.paymentMode} · {r.payment.voucherNumber}
                        </Muted>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
                          <LinkButton title="Share slip" onPress={() => void share(r.payment!.salaryPaymentId)} />
                          {r.payment.canVoid ? <VoidAction what={`Voucher ${r.payment.voucherNumber}`} run={(reason) => money.voidSalaryPayment(r.payment!.salaryPaymentId, reason)} /> : null}
                        </View>
                      </>
                    ) : null}
                  </Panel>
                ))}
              </>
            ) : null}
          </QueryState>
        </>
      ) : null}
    </AppScreen>
  );
}
