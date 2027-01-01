import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import * as money from '../../../api/adminMoney';
import type { FeeReceipt } from '../../../api/adminMoney';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Toggle, useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { confirm, Panel } from '../../../components/look/ui';
import { Line, unsure, UnsureNote } from './parts';
import { allocateOldestFirst, amountOf, concessionApplies, paymentPreview, payRows, receivedCheck, rowError, rupees, selectedLines, toPaise, type PayRow } from './rules';

const MODES = ['Cash', 'Cheque', 'UPI', 'Card', 'Bank Transfer', 'Online'];

export function CollectForm({ studentId, studentName, dues, onDone, onCancel }: { studentId: string; studentName: string; dues: money.FeeDues; onDone: (r: FeeReceipt) => void; onCancel: () => void }) {
  const [rows, setRows] = useState<PayRow[]>(() => payRows(dues.dues, dues.earlierDues));
  const [oldest, setOldest] = useState('');
  const [concessionId, setConcessionId] = useState(0);
  const [reason, setReason] = useState('');
  const [taxId, setTaxId] = useState(0);
  const [mode, setMode] = useState('Cash');
  const [received, setReceived] = useState<string | null>(null);
  const [remarks, setRemarks] = useState('');
  const [applyLate, setApplyLate] = useState(true);
  const [lateNote, setLateNote] = useState('');

  const taxTypes = useLookup(['tax-types'], money.getTaxTypes);
  const concessions = useLookup(['concession-choices'], money.getConcessionChoices);
  const rule = useLookup(['late-rule'], money.getLateFeeRule);

  const lines = selectedLines(rows);
  const tax = taxTypes.data?.find((t) => t.taxTypeId === taxId) ?? null;
  const chosen = concessions.data?.find((c) => c.concessionId === concessionId) ?? null;
  // a concession that no longer matches any ticked installment is dropped
  const concession = chosen && concessionApplies(chosen, rows) ? chosen : null;

  const allocations = useMemo(() => selectedLines(rows).map((l) => ({ feeDueId: l.row.dueId, amount: l.paise / 100 })), [rows]);
  const lateKey = `${allocations.map((a) => `${a.feeDueId}:${a.amount}`).join(',')}|${tax?.taxTypeId ?? ''}`;
  // typing an amount must not ask for a late fee on every key
  const [settled, setSettled] = useState(lateKey);
  useEffect(() => {
    const t = setTimeout(() => setSettled(lateKey), 300);
    return () => clearTimeout(t);
  }, [lateKey]);
  const lateOn = !!rule.data?.charging && allocations.length > 0;
  const late = useLookup(['late-preview', studentId, settled], () => money.previewLateFee(studentId, { allocations, taxTypeId: tax?.taxTypeId }), lateOn && settled === lateKey);
  const lateDue = lateOn && (late.data?.lines.length ?? 0) > 0;
  const lateAdd = lateDue && applyLate ? toPaise(late.data!.total) + toPaise(late.data!.taxAmount) : 0;
  const latePending = lateOn && (settled !== lateKey || late.isFetching);

  const preview = paymentPreview(rows, concession, tax);
  const total = preview.total + lateAdd;
  const waived = preview.waived && lateAdd === 0;
  const receivedText = received ?? rupees(total);
  const check = waived ? { error: null, change: 0 } : receivedCheck(receivedText, total, mode);

  const save = useAdminAction(() =>
    money.recordPayment(studentId, {
      amount: preview.gross / 100,
      ...(tax ? { taxTypeId: tax.taxTypeId } : {}),
      ...(concession ? { concessionId: concession.concessionId, concessionReason: reason.trim() } : {}),
      paymentMode: mode,
      allocations,
      remarks: remarks.trim() || null,
      ...(lateDue ? { applyLateFee: applyLate, ...(applyLate ? {} : { lateFeeNote: lateNote.trim() }) } : {}),
    }),
  );

  const problem =
    lines.length === 0
      ? 'Tick at least one installment.'
      : rows.some((r) => rowError(r))
        ? 'Correct the highlighted amounts.'
        : concession && !reason.trim()
          ? 'A reason is required when a concession is selected.'
          : lateDue && !applyLate && lateNote.trim().length < 5
            ? 'Say why the late fee is waived.'
            : check.error;
  const unknown = unsure(save.error);
  const patch = (id: number, next: Partial<PayRow>) => setRows((all) => all.map((r) => (r.dueId === id ? { ...r, ...next } : r)));

  return (
    <>
      <Panel style={{ gap: 8 }}>
        <Input label="Amount to pay, oldest first (optional)" keyboardType="decimal-pad" value={oldest} onChangeText={setOldest} />
        <View style={{ flexDirection: 'row', gap: 20 }}>
          <LinkButton title="Apply" disabled={amountOf(oldest) === null} onPress={() => setRows((r) => allocateOldestFirst(r, toPaise(oldest)))} />
          <LinkButton title="Select all" onPress={() => setRows((all) => all.map((r) => ({ ...r, checked: true, amount: rupees(r.outstanding) })))} />
          <LinkButton title="Clear" onPress={() => setRows((all) => all.map((r) => ({ ...r, checked: false, amount: rupees(r.outstanding) })))} />
        </View>
      </Panel>
      {rows.map((r) => (
        <Panel key={r.dueId} style={{ gap: 8 }}>
          <Toggle label={`${r.feeTypeName} · due ${formatFull(r.dueDate.slice(0, 10))}`} value={r.checked} onChange={(checked) => patch(r.dueId, { checked })} />
          <Muted>
            ₹{rupees(r.outstanding)} outstanding · {r.status}
            {r.yearName ? ` · ${r.yearName}` : ''}
          </Muted>
          {r.checked ? <Input label="Pay now" keyboardType="decimal-pad" value={r.amount} onChangeText={(amount) => patch(r.dueId, { amount })} error={rowError(r) ?? undefined} /> : null}
        </Panel>
      ))}

      <Select label="Concession" value={concession ? concessionId : 0} onChange={setConcessionId} options={[{ value: 0, label: 'None' }, ...(concessions.data ?? []).filter((c) => concessionApplies(c, rows)).map((c) => ({ value: c.concessionId, label: `${c.concessionName} (${c.concessionType === 'PERCENTAGE' ? `${c.value}%` : `₹${c.value}`})` }))]} />
      {concession ? <Input label="Reason for the concession" multiline maxLength={500} value={reason} onChangeText={setReason} /> : null}
      <Select label="Tax" value={taxId} onChange={setTaxId} options={[{ value: 0, label: 'None' }, ...(taxTypes.data ?? []).filter((t) => t.isActive).map((t) => ({ value: t.taxTypeId, label: `${t.taxName} (${t.ratePercent}%)` }))]} />
      {lateDue ? (
        <Panel style={{ gap: 8 }}>
          {late.data!.lines.map((l) => (
            <Line key={l.feeDueId} label={`${l.feeType}: ${l.daysLate} days late`} value={inr(l.amount)} />
          ))}
          <Toggle label={`Charge the late fee (${inr(late.data!.total)})`} value={applyLate} onChange={setApplyLate} />
          {applyLate ? null : <Input label="Why is it waived?" multiline maxLength={500} value={lateNote} onChangeText={setLateNote} />}
        </Panel>
      ) : null}
      {waived ? null : (
        <>
          <Select
            label="Payment mode"
            value={mode}
            onChange={(v) => {
              setMode(v);
              setReceived(null);
            }}
            options={MODES.map((m) => ({ value: m, label: m }))}
          />
          <Input label="Amount received" keyboardType="decimal-pad" value={receivedText} onChangeText={setReceived} />
        </>
      )}
      <Input label="Remarks (optional)" maxLength={500} value={remarks} onChangeText={setRemarks} />

      <Panel style={{ gap: 6 }}>
        <Line label="Fee amount" value={inr(preview.gross / 100)} />
        {preview.discount ? <Line label="Concession" value={`- ${inr(preview.discount / 100)}`} /> : null}
        {lateAdd ? <Line label="Late fee (with its tax)" value={inr(lateAdd / 100)} /> : null}
        {preview.tax ? <Line label="Tax" value={inr(preview.tax / 100)} /> : null}
        <Line label="To collect" value={`₹${rupees(total)}`} strong color={palette.green} />
        {check.change ? <Line label="Give back" value={`₹${rupees(check.change)}`} strong /> : null}
      </Panel>

      {unknown ? <UnsureNote what="the receipts below" /> : <ErrorLine error={save.error} />}
      {problem ? <Text variant="small">{problem}</Text> : null}
      <Button
        title="Record payment"
        disabled={!!problem || latePending || unknown}
        loading={save.isPending}
        onPress={() => confirm('Record this payment?', `₹${rupees(total)} from ${studentName} by ${waived ? 'concession' : mode}.`, 'Record', () => save.mutate(undefined, { onSuccess: onDone }))}
      />
      <Button title={unknown ? 'Back to fees' : 'Cancel'} variant="ghost" onPress={onCancel} />
    </>
  );
}
