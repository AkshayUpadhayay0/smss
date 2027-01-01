import { useState } from 'react';
import { messageOf } from '../../api/errors';
import { Chip, type ChipTone } from '../../components/Chip';
import { Text } from '../../components/Text';
import { AppScreen } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { formatFull } from '../../lib/dates';
import { rupees } from '../family/rules';
import { useIsOpen } from '../lock/queries';
import { useCurrentChild, useDashboard, useFees, useReceipt } from './queries';
import { useChildId } from './source';
import { YearBanner } from './YearBanner';
import { monthFee, unpaid, type MonthFee } from './rules';
import { EmptyPanel, Line, SectionTitle, StudentHeader, useTitle } from './ui';

const TONE: Record<MonthFee['state'], ChipTone> = { Paid: 'success', Due: 'warning', Overdue: 'danger', None: 'neutral' };

/** The receipt of one payment of a child (the parent API has it; a student's has none). */
function Receipt({ paymentId }: { paymentId: number }) {
  const q = useReceipt(paymentId);
  if (q.isPending) return <Text variant="small">Loading the receipt…</Text>;
  if (!q.data) return <Text variant="small">{q.error ? messageOf(q.error) : 'The receipt could not be opened.'}</Text>;
  const r = q.data;
  return (
    <>
      <Text variant="label">{r.school.name}</Text>
      <Text variant="small">
        {r.student.name} ({r.student.studentId}){r.student.className ? ` · ${r.student.className}` : ''}
      </Text>
      {r.lines.map((l) => (
        <Text key={l.feeTypeName + l.dueDate} variant="small">
          {l.feeTypeName} (due {formatFull(l.dueDate)}): {rupees(l.allocatedAmount)}
        </Text>
      ))}
      {r.lateFee?.decision === 'APPLIED' ? <Text variant="small">Late fee: {rupees(r.lateFee.amount)}</Text> : null}
      {r.taxAmount ? <Text variant="small">Tax: {rupees(r.taxAmount)}</Text> : null}
      <Text variant="label">
        Total paid: {rupees(r.amount)} ({r.paymentMode})
      </Text>
    </>
  );
}

/** Read only: the student sees what is due and what was paid. Fees are paid at the school. */
export function StudentFees() {
  const title = useTitle();
  const fees = useFees();
  const dashboard = useDashboard();
  const child = !!useChildId();
  const childYear = useCurrentChild()?.academicYearName;
  const open = useIsOpen();
  const receiptsOnly = !open('FEES'); // locked: what was already paid, and nothing about what is owed
  const [receiptId, setReceiptId] = useState<number | null>(null);
  const f = fees.data;
  const yearName = f?.academicYearName ?? childYear;
  const today = dashboard.data?.today;
  const month = f && today ? monthFee(f.dues, today) : null;
  const due = f ? unpaid(f.dues) : [];
  const refresh = () => {
    void fees.refetch();
    void dashboard.refetch();
  };
  return (
    <AppScreen header={<StudentHeader title={title('fees')} subtitle={yearName ? `Academic year ${yearName}` : null} />} onRefresh={refresh} refreshing={fees.isRefetching}>
      <QueryState loading={fees.isPending || dashboard.isPending} error={fees.error ?? dashboard.error} onRetry={refresh}>
        <YearBanner warningOnly />
        {f && !f.hasFees && !receiptsOnly ? <EmptyPanel title="No fees set up yet" message="Fees show here once the school adds them." /> : null}
        {f?.hasFees && month && !receiptsOnly ? (
          <>
            <Line
              icon="dollar-sign"
              color="#047857"
              title={month.title}
              subtitle={month.state === 'None' ? 'Nothing falls due this month' : month.balance > 0 ? `${rupees(month.balance)} to pay` : 'No amount due'}
              right={month.state === 'None' ? undefined : <Chip label={month.state} tone={TONE[month.state]} />}
            />
            <Line title="This year" subtitle={`Paid ${rupees(f.totalPaid)} of ${rupees(f.totalDue)} · Balance ${rupees(f.balance)}`} />
            {(f.earlierYears ?? []).map((y) => (
              <Line key={y.academicYearId} title={`Unpaid from ${y.academicYearName}`} subtitle={rupees(y.outstanding)} />
            ))}
            {due.length ? <SectionTitle>To be paid</SectionTitle> : null}
            {due.map((d, i) => (
              <Line
                key={i}
                title={d.feeTypeName}
                subtitle={`${rupees(d.balance)} · Due ${formatFull(d.dueDate)}`}
                right={d.status === 'Overdue' ? <Chip label="Overdue" tone="danger" icon="alert-circle" /> : undefined}
              />
            ))}
          </>
        ) : null}
        {f ? (
          <>
            <SectionTitle>Payment history</SectionTitle>
            {f.payments.length === 0 ? <EmptyPanel title="No payments yet" /> : null}
            {f.payments.map((p) => (
              <Line
                key={p.receiptNumber}
                title={formatFull(p.paymentDate.slice(0, 10))}
                subtitle={`${rupees(p.amount)} · Receipt ${p.receiptNumber} · ${p.paymentMode}`}
                right={<Chip label="Paid" tone="success" />}
                onPress={child && p.paymentId ? () => setReceiptId(receiptId === p.paymentId ? null : p.paymentId!) : undefined}
              >
                {p.lateFee?.decision === 'APPLIED' ? <Text variant="small">Includes late fee {rupees(p.lateFee.amount)}</Text> : null}
                {child && p.paymentId && receiptId === p.paymentId ? <Receipt paymentId={p.paymentId} /> : null}
              </Line>
            ))}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
