import { useState } from 'react';
import * as api from '../../../api/adminTransport';
import type { StudentTransport, TransportPreview, TransportRequest } from '../../../api/adminTransport';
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
import { isMoney } from '../money/rules';
import { Heading, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { confirm, Panel } from '../../../components/look/ui';
import { clampDay, transportRequest } from './rules';

function Dues({ title, rows }: { title: string; rows: TransportPreview['create'] }) {
  return (
    <Panel style={{ gap: 4 }}>
      <Text variant="label">
        {title} ({rows.length})
      </Text>
      {rows.map((d, i) => (
        <Muted key={i}>
          {formatFull(d.dueDate.slice(0, 10))} · {inr(d.amountDue)} · {d.note}
        </Muted>
      ))}
    </Panel>
  );
}

function Form({ studentId, data, today }: { studentId: string; data: StudentTransport; today: string }) {
  const open = useIsOpen();
  const a = data.assignment;
  const areas = useLookup(['areas-active'], () => api.listAreas({ status: 'Active', page: 1, pageSize: 100 }), open('TRANSPORT'));
  const [areaId, setAreaId] = useState<number | null>(a?.areaIsActive ? a.areaId : null);
  const [start, setStart] = useState(() => clampDay(today, data.academicYearStart?.slice(0, 10), data.academicYearEnd?.slice(0, 10)));
  const [override, setOverride] = useState(a?.overrideAmount != null);
  const [amount, setAmount] = useState(a?.overrideAmount?.toString() ?? '');
  const [reason, setReason] = useState(a?.overrideReason ?? '');
  const [pending, setPending] = useState<{ request: TransportRequest | null; preview: TransportPreview } | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const review = useAdminAction(async (request: TransportRequest | null) => ({ request, preview: request ? await api.previewAssign(studentId, request) : await api.previewStop(studentId) }));
  const apply = useAdminAction(async () => {
    if (pending!.request) await api.assignTransport(studentId, pending!.request);
    else await api.stopTransport(studentId);
  });

  function check() {
    setNote(null);
    const request = transportRequest(a, { areaId: areaId!, startDate: start, override, amount: override ? Number(amount) : null, reason });
    if (!request) return setNote('Nothing to change.');
    review.mutate(request, { onSuccess: setPending });
  }
  const overrideProblem = override && (!isMoney(amount) || reason.trim().length < 10);

  if (pending) {
    const p = pending.preview;
    return (
      <>
        {p.message ? <Muted>{p.message}</Muted> : null}
        {p.action !== 'NONE' ? (
          <>
            <Muted>
              Billed {p.frequency.toLowerCase()}, due day {p.dueDay}
              {p.startDate ? ` · starts ${formatFull(p.startDate.slice(0, 10))}` : ''}
              {p.effectiveFee === null ? '' : ` · ${inr(p.effectiveFee)}`}
            </Muted>
            <Dues title={`To be created, ${inr(p.createTotal)}`} rows={p.create} />
            <Dues title={`To be removed, ${inr(p.removeTotal)}`} rows={p.remove} />
            <Dues title="Kept as they are" rows={p.keep} />
          </>
        ) : null}
        <ErrorLine error={apply.error} />
        <Button title="Confirm" loading={apply.isPending} onPress={() => confirm(pending.request ? 'Save this transport?' : 'Stop transport?', 'The fees change as shown.', 'Confirm', () => apply.mutate(undefined, { onSuccess: () => setPending(null) }))} />
        <Button title="Back" variant="ghost" onPress={() => setPending(null)} />
      </>
    );
  }

  return (
    <Panel style={{ gap: 10 }}>
      {open('TRANSPORT') ? (
        <>
          <Select label={a ? 'Change area' : 'Assign an area'} value={areaId} onChange={setAreaId} options={(areas.data?.items ?? []).map((x) => ({ value: x.areaId, label: x.areaName }))} />
          {a ? null : (
            <DateField label="Start date" value={start} initial={start} min={data.academicYearStart?.slice(0, 10)} max={data.academicYearEnd?.slice(0, 10)} onChange={setStart} />
          )}
          <Toggle label="Charge this student a different amount" value={override} onChange={setOverride} />
          {override ? (
            <>
              <Input label="Amount (₹)" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
              <Input label="Reason" hint="At least 10 characters" value={reason} onChangeText={setReason} />
            </>
          ) : null}
        </>
      ) : null}
      <ErrorLine error={review.error} />
      {note ? <Muted>{note}</Muted> : null}
      {open('TRANSPORT') ? <Button title="Review change" variant="secondary" disabled={areaId === null || overrideProblem} loading={review.isPending} onPress={check} /> : null}
      {a ? <LinkButton title="Stop transport" color={palette.red} disabled={review.isPending} onPress={() => review.mutate(null, { onSuccess: setPending })} /> : null}
    </Panel>
  );
}

/** On a student's page: the school-bus area and its fee, always changed through a preview. */
export function StudentTransportSection({ studentId }: { studentId: string }) {
  const open = useIsOpen();
  const today = useSchoolAdminDashboard().data?.today;
  const transport = useLookup(['student-transport', studentId], () => api.getStudentTransport(studentId));
  const d = transport.data;
  const a = d?.assignment;
  if (!open('TRANSPORT') && !a) return null;
  return (
    <>
      <Heading>Transport</Heading>
      <QueryState loading={transport.isPending} error={d ? null : transport.error} onRetry={() => void transport.refetch()}>
        {d ? (
          <>
            <Panel style={{ gap: 4 }}>
              <Text variant="body" color={palette.ink}>
                {a ? a.areaName : 'Not using school transport'}
              </Text>
              <Muted>
                {d.academicYearName}
                {a?.effectiveFee != null ? ` · ${inr(a.effectiveFee)}` : ''}
                {a?.startDate ? ` · from ${formatFull(a.startDate.slice(0, 10))}` : ''}
              </Muted>
              {a && !a.areaIsActive ? <ErrorLine error="This area is inactive, so no bus is shown to the student." /> : null}
            </Panel>
            {d.isClosedYear ? (
              <Muted>This academic year is closed: transport cannot be changed.</Muted>
            ) : today ? (
              // a new key after a change starts the form from the saved values
              <Form key={`${a?.areaId ?? 0}-${a?.overrideAmount ?? ''}`} studentId={studentId} data={d} today={today} />
            ) : null}
          </>
        ) : null}
      </QueryState>
    </>
  );
}
