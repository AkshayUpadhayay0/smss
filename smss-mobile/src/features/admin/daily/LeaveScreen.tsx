import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import * as daily from '../../../api/adminDaily';
import type { Leave, LeaveKind } from '../../../api/adminDaily';
import { getMySections, getSectionAttendance } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { View } from 'react-native';
import { formatFull } from '../../../lib/dates';
import { useSchoolAdminDashboard } from '../queries';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { ErrorLine, LinkButton, Muted, useAdminAction } from './parts';

const STATUSES = ['Pending', 'Approved', 'Rejected', 'Cancelled', 'All'];

function RecordForm({ kind, today, done }: { kind: LeaveKind; today: string; done: () => void }) {
  const [sectionId, setSectionId] = useState<number | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [type, setType] = useState<number | null>(null);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState<string | null>(null);

  const types = useQuery({ queryKey: ['admin', 'leave-types', kind], queryFn: () => daily.getLeaveTypes(kind) });
  const employees = useQuery({ queryKey: ['admin', 'employees-active'], queryFn: daily.getActiveEmployees, enabled: kind === 'staff' });
  const sections = useQuery({ queryKey: ['admin', 'markable'], queryFn: getMySections, enabled: kind === 'student' });
  const roster = useQuery({ queryKey: ['admin', 'leave-roster', sectionId], queryFn: () => getSectionAttendance(sectionId!), enabled: kind === 'student' && sectionId !== null });
  const save = useAdminAction(() => daily.recordLeave(kind, person!, { leaveTypeId: type!, fromDate: from, toDate: to, reason: reason.trim() }));

  const people =
    kind === 'staff'
      ? (employees.data?.items ?? []).map((e) => ({ value: e.employeeId, label: `${e.fullName} (${e.employeeId})` }))
      : (roster.data?.students ?? []).filter((s) => s.onRoster).map((s) => ({ value: s.studentId, label: `${s.fullName} (${s.studentId})` }));

  function submit() {
    if (!person || type === null || !reason.trim()) return setMissing('Choose the person and leave type, and give a reason.');
    setMissing(null);
    save.mutate(undefined, { onSuccess: done });
  }

  return (
    <Panel style={{ gap: 12 }}>
      {kind === 'student' ? (
        <Select
          label="Class and section"
          value={sectionId}
          onChange={(v) => {
            setSectionId(v);
            setPerson(null);
          }}
          options={(sections.data?.sections ?? []).map((s) => ({ value: s.sectionId, label: `${s.className} · ${s.sectionName}` }))}
        />
      ) : null}
      <Select label={kind === 'staff' ? 'Employee' : 'Student'} value={person} onChange={setPerson} options={people} />
      <Select label="Leave type" value={type} onChange={setType} options={(types.data ?? []).map((t) => ({ value: t.leaveTypeId, label: t.typeName }))} />
      <DateField
        label="From"
        value={from}
        initial={today}
        onChange={(v) => {
          setFrom(v);
          if (to < v) setTo(v);
        }}
      />
      <DateField label="To" value={to} initial={from} min={from} onChange={setTo} />
      <Input label="Reason" multiline maxLength={500} value={reason} onChangeText={setReason} />
      <ErrorLine error={missing ?? save.error ?? types.error ?? employees.error ?? sections.error ?? roster.error} />
      <Button title="Submit request" onPress={submit} loading={save.isPending} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function Request({ leave, kind }: { leave: Leave; kind: LeaveKind }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const decide = useAdminAction((body: { decision: 'Approve' | 'Reject'; decisionReason?: string }) => daily.decide(kind, leave.leaveRequestId, body));
  const cancel = useAdminAction(() => daily.cancelLeave(kind, leave.leaveRequestId));
  const name = leave.employeeName ?? leave.studentName ?? '';
  const group = [leave.className, leave.sectionName].filter(Boolean).join(' · ');
  const busy = decide.isPending || cancel.isPending;
  const when = leave.fromDate === leave.toDate ? formatFull(leave.fromDate) : `${formatFull(leave.fromDate)} – ${formatFull(leave.toDate)}`;

  return (
    <Panel style={{ gap: 4 }}>
      <Text variant="body" weight="bold" color={palette.ink}>
        {name}
        {group ? ` · ${group}` : ''}
      </Text>
      <Muted>
        {leave.leaveTypeName} · {when} · {leave.days} {leave.days === 1 ? 'day' : 'days'}
      </Muted>
      <Text variant="small">{leave.reason}</Text>
      <Muted>
        {leave.status}
        {leave.decidedByName ? ` by ${leave.decidedByName}` : ''}
        {leave.decisionReason ? `: ${leave.decisionReason}` : ''}
      </Muted>
      <ErrorLine error={decide.error ?? cancel.error} />
      {leave.status !== 'Pending' ? null : rejecting ? (
        <View style={{ gap: 8 }}>
          <Input label="Reason for rejecting" hint="The applicant will see this" multiline maxLength={500} value={reason} onChangeText={setReason} />
          <Button title="Reject" variant="danger" disabled={!reason.trim()} loading={decide.isPending} onPress={() => decide.mutate({ decision: 'Reject', decisionReason: reason.trim() })} />
          <Button title="Back" variant="ghost" onPress={() => setRejecting(false)} />
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 20 }}>
          <LinkButton
            title="Approve"
            color={palette.green}
            disabled={busy}
            onPress={() => confirm('Approve leave?', `${name}: ${when}`, 'Approve', () => decide.mutate({ decision: 'Approve' }))}
          />
          <LinkButton title="Reject" color={palette.red} disabled={busy} onPress={() => setRejecting(true)} />
          <LinkButton title="Cancel request" color={palette.muted} disabled={busy} onPress={() => confirm('Cancel leave request?', `${name}: ${when}`, 'Cancel request', () => cancel.mutate(undefined))} />
        </View>
      )}
    </Panel>
  );
}

export function AdminLeaves({ initial }: { initial: LeaveKind }) {
  const [kind, setKind] = useState<LeaveKind>(initial);
  const [status, setStatus] = useState('Pending');
  const [recording, setRecording] = useState(false);
  const close = useCallback(() => setRecording(false), []);
  useCloseOnBack(recording, close);
  const today = useSchoolAdminDashboard().data?.today;
  const list = useQuery({ queryKey: ['admin', 'leaves', kind, status], queryFn: () => daily.getLeaves(kind, status === 'All' ? '' : status) });

  return (
    <AppScreen header={<PageHeader back title="Leave Requests" subtitle="Staff and students" />} onRefresh={() => void list.refetch()}>
      <Segmented
        options={[
          { value: 'staff', label: 'Staff' },
          { value: 'student', label: 'Students' },
        ]}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setRecording(false);
        }}
      />
      {recording && today ? (
        <RecordForm kind={kind} today={today} done={close} />
      ) : (
        <>
          <Button title="Record leave" icon="plus" variant="secondary" disabled={!today} onPress={() => setRecording(true)} />
          <Select label="Status" value={status} onChange={setStatus} options={STATUSES.map((s) => ({ value: s, label: s }))} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No leave requests', icon: 'calendar' } : null}>
            {(list.data ?? []).map((l) => (
              <Request key={`${kind}-${l.leaveRequestId}`} leave={l} kind={kind} />
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
