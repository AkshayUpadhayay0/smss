import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as money from '../../../api/adminMoney';
import type { FeeReceipt, PaymentSummary } from '../../../api/adminMoney';
import { messageOf } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { useIsOpen } from '../../lock/queries';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Heading, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { CollectForm } from './CollectForm';
import { Line, VoidAction } from './parts';
import { Receipt } from './Receipt';
import { amountOf, newRequestId, toPaise } from './rules';

function RefundForm({ payment, refundable, done }: { payment: PaymentSummary; refundable: number; done: () => void }) {
  const today = useSchoolAdminDashboard().data?.today;
  const [requestId] = useState(newRequestId); // the same id on a retry: the server records it once
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [mode, setMode] = useState('Cash');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const value = amountOf(amount);
  const save = useAdminAction(() => money.refundPayment(payment.paymentId, { amount: value!, date: (date ?? today)!, paymentMode: mode, reference: reference.trim() || null, reason: reason.trim(), requestId }));
  const tooMuch = value !== null && toPaise(value) > toPaise(refundable);
  return (
    <Panel style={{ gap: 10 }}>
      <Text variant="body" weight="bold">
        Refund from receipt {payment.receiptNumber}
      </Text>
      <Muted>Up to {inr(refundable)} can be refunded. The receipt and the dues are not changed.</Muted>
      <Input label="Amount" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} error={tooMuch ? `At most ${inr(refundable)}` : undefined} />
      {today ? <DateField label="Date" value={date ?? today} initial={today} max={today} onChange={setDate} /> : null}
      <Select label="Mode" value={mode} onChange={setMode} options={['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Online'].map((m) => ({ value: m, label: m }))} />
      <Input label="Reference (optional)" maxLength={100} value={reference} onChangeText={setReference} />
      <Input label="Reason" multiline maxLength={500} value={reason} onChangeText={setReason} />
      <ErrorLine error={save.error} />
      <Button
        title="Record refund"
        disabled={value === null || tooMuch || !reason.trim() || !today}
        loading={save.isPending}
        onPress={() => confirm('Record this refund?', `${inr(value!)} is paid out from ${payment.receiptNumber}.`, 'Refund', () => save.mutate(undefined, { onSuccess: done }))}
      />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function FeeHeads({ studentId }: { studentId: string }) {
  const fees = useLookup(['student-fees', studentId], () => money.getStudentFees(studentId));
  const items = useLookup(['fee-items', studentId], () => money.getFeeItems(studentId));
  const [structureId, setStructureId] = useState<number | null>(null);
  const assign = useAdminAction(() => money.assignStructure(studentId, structureId!));
  const change = useAdminAction((v: { id: number; body: { installmentPlan?: string; isApplicable?: boolean } }) => money.updateFeeItem(studentId, v.id, v.body));
  const drop = useAdminAction((c: { concessionId: number; academicYearId?: number }) => money.removeConcession(studentId, c.concessionId, c.academicYearId));
  const f = fees.data;

  return (
    <>
      <Heading>Fee structure</Heading>
      <QueryState loading={fees.isPending} error={fees.error} onRetry={() => void fees.refetch()}>
        <Panel style={{ gap: 10 }}>
          <Text variant="body" color={palette.ink}>
            {f?.structureName ?? 'No fee structure assigned'}
          </Text>
          {f?.availableStructures.length ? (
            <>
              <Select label="Assign a structure" value={structureId} onChange={setStructureId} options={f.availableStructures.map((s) => ({ value: s.feeStructureId, label: s.structureName }))} />
              <ErrorLine error={assign.error} />
              <Button title="Assign" variant="secondary" disabled={structureId === null} loading={assign.isPending} onPress={() => confirm('Assign this fee structure?', 'The student’s fees are set from it.', 'Assign', () => assign.mutate(undefined))} />
            </>
          ) : null}
        </Panel>
        {(items.data?.items ?? []).map((i) => (
          <Panel key={i.studentFeeItemId} style={{ gap: 8 }}>
            <Line label={i.feeTypeName} value={i.isApplicable ? inr(i.netAmount) : 'Not included'} />
            <Muted>{i.installmentPlanName}</Muted>
            {i.source === 'TRANSPORT' ? (
              <Muted>Transport fees are managed under Transport.</Muted>
            ) : (
              <>
                {i.isApplicable && i.allowedPlans.length > 1 ? (
                  <Select label="Installment plan" value={i.installmentPlan} onChange={(installmentPlan) => change.mutate({ id: i.studentFeeItemId, body: { installmentPlan } })} options={i.allowedPlans.map((p) => ({ value: p.code, label: p.name }))} />
                ) : null}
                {i.isOptional ? (
                  <LinkButton
                    title={i.isApplicable ? 'Remove this fee' : 'Add this fee'}
                    disabled={change.isPending}
                    onPress={() => confirm(i.isApplicable ? 'Remove this fee?' : 'Add this fee?', i.feeTypeName, i.isApplicable ? 'Remove' : 'Add', () => change.mutate({ id: i.studentFeeItemId, body: { isApplicable: !i.isApplicable } }))}
                  />
                ) : null}
              </>
            )}
          </Panel>
        ))}
        <ErrorLine error={change.error} />
        {f?.concessions.length ? <Heading>Concessions</Heading> : null}
        {(f?.concessions ?? []).map((c) => (
          <Panel key={c.concessionId} style={{ gap: 4 }}>
            <Line label={c.concessionName} value={c.concessionType === 'PERCENTAGE' ? `${c.value}%` : inr(c.value)} />
            <LinkButton title="Remove" color={palette.red} disabled={drop.isPending} onPress={() => confirm('Remove this concession?', c.concessionName, 'Remove', () => drop.mutate(c))} />
          </Panel>
        ))}
        <ErrorLine error={drop.error} />
      </QueryState>
    </>
  );
}

export function AdminStudentFees({ studentId, name }: { studentId: string; name: string }) {
  const open = useIsOpen();
  const dues = useLookup(['dues', studentId], () => money.getDues(studentId));
  const payments = useLookup(['payments', studentId], () => money.getPayments(studentId));
  const refunds = useLookup(['refunds', studentId], () => money.getRefunds(studentId), open('FINANCE'));
  const [collecting, setCollecting] = useState(false);
  const [receipt, setReceipt] = useState<FeeReceipt | null>(null);
  const [refunding, setRefunding] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const close = useCallback(() => {
    setCollecting(false);
    setReceipt(null);
    setRefunding(null);
  }, []);
  useCloseOnBack(collecting || !!receipt || refunding !== null, close);
  const d = dues.data;
  const activeRefunds = (refunds.data?.items ?? []).filter((r) => r.status === 'Active');
  const refundedOf = (paymentId: number) => activeRefunds.filter((r) => r.paymentId === paymentId).reduce((s, r) => s + toPaise(r.amount), 0) / 100;
  const owing = (d?.outstanding ?? 0) + (d?.outstandingEarlierYears ?? 0);

  async function view(paymentId: number) {
    setError(null);
    try {
      setReceipt(await money.getReceipt(paymentId));
    } catch (e) {
      setError(messageOf(e));
    }
  }

  const reload = () => {
    void dues.refetch();
    void payments.refetch();
  };

  return (
    <AppScreen header={<PageHeader back title={collecting ? 'Collect Fee' : 'Fees'} subtitle={name} />} onRefresh={collecting ? undefined : reload}>
      {receipt ? (
        <Receipt receipt={receipt} onDone={() => setReceipt(null)} />
      ) : collecting && d ? (
        <CollectForm
          studentId={studentId}
          studentName={name}
          dues={d}
          onCancel={() => setCollecting(false)}
          onDone={(r) => {
            setCollecting(false);
            setReceipt(r);
          }}
        />
      ) : (
        <QueryState loading={dues.isPending} error={d ? null : dues.error} onRetry={reload}>
          {d ? (
            <>
              <Panel style={{ gap: 6 }}>
                <Line label="Total due this year" value={inr(d.totalDue)} />
                <Line label="Paid" value={inr(d.totalPaid)} />
                <Line label="Outstanding" value={inr(d.outstanding)} strong />
                {d.overdueAmount ? <Line label="Overdue" value={inr(d.overdueAmount)} color={palette.red} /> : null}
                {d.outstandingEarlierYears ? <Line label="From earlier years" value={inr(d.outstandingEarlierYears)} color={palette.red} /> : null}
              </Panel>
              <Button title="Collect fee" icon="credit-card" disabled={owing <= 0} onPress={() => setCollecting(true)} />

              <Heading>Installments</Heading>
              {d.dues.length === 0 ? <Muted>No installments.</Muted> : null}
              {d.dues.map((x) => (
                <Panel key={x.feeDueId} style={{ gap: 4 }}>
                  <Line label={`${x.feeTypeName} · ${formatFull(x.dueDate.slice(0, 10))}`} value={inr(x.amountDue)} />
                  <Muted>
                    {x.status}
                    {x.outstanding > 0 ? ` · ${inr(x.outstanding)} left` : ''}
                  </Muted>
                </Panel>
              ))}

              <Heading>Receipts</Heading>
              <ErrorLine error={error ?? payments.error} />
              {payments.data?.length === 0 ? <Muted>No payments yet.</Muted> : null}
              {(payments.data ?? []).map((p) => {
                const total = p.totalAmount ?? p.amount;
                const refunded = refundedOf(p.paymentId);
                const refundable = Math.max(toPaise(p.amount) - toPaise(refunded), 0) / 100;
                return (
                  <Panel key={p.paymentId} style={{ gap: 4 }}>
                    <Line label={`${p.receiptNumber} · ${formatFull(p.paymentDate.slice(0, 10))}`} value={inr(total)} />
                    <Muted>
                      {p.paymentMode} · {p.status}
                      {refunded ? ` · ${inr(refunded)} refunded` : ''}
                      {p.voidReason ? ` · ${p.voidReason}` : ''}
                    </Muted>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
                      <LinkButton title="View receipt" onPress={() => void view(p.paymentId)} />
                      {p.status === 'Active' && open('FINANCE') && refundable > 0 ? <LinkButton title="Refund" onPress={() => setRefunding(p.paymentId)} /> : null}
                      {p.status === 'Active' && !refunded ? <VoidAction what={`Receipt ${p.receiptNumber}`} run={(r) => money.voidPayment(p.paymentId, r)} /> : null}
                    </View>
                    {refunding === p.paymentId ? <RefundForm payment={p} refundable={refundable} done={() => setRefunding(null)} /> : null}
                  </Panel>
                );
              })}
              {activeRefunds.length ? <Heading>Refunds</Heading> : null}
              {activeRefunds.map((r) => (
                <Panel key={r.refundId} style={{ gap: 4 }}>
                  <Line label={`${r.voucherNumber} · from ${r.receiptNumber}`} value={inr(r.amount)} />
                  <Muted>
                    {formatFull(r.date.slice(0, 10))} · {r.reason}
                  </Muted>
                  <VoidAction what={`Refund ${r.voucherNumber}`} run={(reason) => money.voidRefund(r.refundId, reason)} />
                </Panel>
              ))}
              <FeeHeads studentId={studentId} />
            </>
          ) : null}
        </QueryState>
      )}
    </AppScreen>
  );
}

