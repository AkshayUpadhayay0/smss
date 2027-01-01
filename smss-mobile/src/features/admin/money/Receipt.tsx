import { Share } from 'react-native';
import type { FeeReceipt } from '../../../api/adminMoney';
import { Button } from '../../../components/Button';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { inr } from '../derive';
import { Muted } from '../daily/parts';
import { palette } from '../../../components/look/theme';
import { Panel } from '../../../components/look/ui';
import { Line } from './parts';

function totals(r: FeeReceipt): [string, string][] {
  const rows: [string, string][] = [['Fee amount', inr(r.grossAmount ?? r.feeAmount ?? r.amount)]];
  if (r.concessionName && r.concessionAmount) rows.push([`Concession: ${r.concessionName}`, `- ${inr(r.concessionAmount)}`]);
  if (r.lateFee?.decision === 'APPLIED' && r.lateFee.amount > 0) rows.push(['Late fee', inr(r.lateFee.amount)]);
  if (r.taxName) rows.push([`Tax: ${r.taxName}`, inr(r.taxAmount ?? 0)]);
  rows.push(['Total paid', inr(r.totalAmount ?? r.amount)]);
  return rows;
}

const receiptText = (r: FeeReceipt) =>
  [
    r.school.name,
    r.school.address ?? '',
    `Receipt ${r.receiptNumber}${r.status === 'Voided' ? ' (VOIDED)' : ''} · ${formatFull(r.paymentDate.slice(0, 10))}`,
    `${r.student.name} (${r.student.studentId})${r.student.className ? ` · ${r.student.className}` : ''}`,
    ...r.lines.map((l) => `${l.feeTypeName}, due ${formatFull(l.dueDate.slice(0, 10))}: ${inr(l.allocatedAmount)}`),
    ...totals(r).map(([k, v]) => `${k}: ${v}`),
    `Mode: ${r.paymentMode}`,
    r.collectedByName ? `Collected by ${r.collectedByName}` : '',
  ]
    .filter(Boolean)
    .join('\n');

export function Receipt({ receipt: r, onDone }: { receipt: FeeReceipt; onDone: () => void }) {
  return (
    <Panel style={{ gap: 8 }}>
      <Text variant="heading" weight="bold" color={palette.ink}>
        Receipt {r.receiptNumber}
        {r.status === 'Voided' ? ' (voided)' : ''}
      </Text>
      <Muted>
        {r.student.name} · {r.student.studentId} · {formatFull(r.paymentDate.slice(0, 10))} · {r.paymentMode}
      </Muted>
      {r.lines.map((l) => (
        <Line key={l.feeDueId} label={`${l.feeTypeName} (due ${formatFull(l.dueDate.slice(0, 10))})`} value={inr(l.allocatedAmount)} />
      ))}
      {totals(r).map(([k, v]) => (
        <Line key={k} label={k} value={v} strong={k === 'Total paid'} />
      ))}
      <Button title="Share receipt" icon="share" variant="secondary" onPress={() => void Share.share({ message: receiptText(r) })} />
      <Button title="Done" onPress={onDone} />
    </Panel>
  );
}
