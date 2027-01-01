import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import * as daily from '../../api/adminDaily';
import { messageOf } from '../../api/errors';
import * as teacher from '../../api/teacher';
import { Button } from '../../components/Button';
import { DateField } from '../../components/DateField';
import { Input } from '../../components/Input';
import { palette } from '../../components/look/theme';
import { confirm, Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Segmented } from '../../components/Segmented';
import { Select } from '../../components/Select';
import { Text } from '../../components/Text';
import { formatShort } from '../../lib/dates';
import { leaveProblem } from '../student/rules';
import { LeaveStatusChip } from '../student/parts';
import { EmptyPanel, Line } from '../student/ui';
import { Page } from './Page';
import { teacherKeys, useTeacherDashboard } from './queries';
import { LEAVE_REASON_MAX } from './rules';

function Problem({ text }: { text: string | null }) {
  return text ? (
    <Text variant="small" color={palette.red} accessibilityRole="alert">
      {text}
    </Text>
  ) : null;
}

function Apply({ today, sent }: { today: string; sent: () => void }) {
  const client = useQueryClient();
  const types = useQuery({ queryKey: teacherKeys.leaveTypes, queryFn: () => daily.getLeaveTypes('staff') });
  const [form, setForm] = useState({ leaveTypeId: null as number | null, fromDate: today, toDate: today, reason: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const options = (types.data ?? []).map((t) => ({ value: t.leaveTypeId, label: t.typeName }));
  // with only one kind of leave there is nothing to choose
  const leaveTypeId = form.leaveTypeId ?? (options.length === 1 ? options[0].value : null);
  const apply = useMutation({
    mutationFn: teacher.applyStaffLeave,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: teacherKeys.myLeave });
      sent();
    },
  });
  const set = (next: Partial<typeof form>) => setForm((f) => ({ ...f, ...next }));
  function send() {
    const wrong = leaveProblem({ ...form, leaveTypeId });
    setProblem(wrong);
    if (!wrong) apply.mutate({ leaveTypeId: leaveTypeId!, fromDate: form.fromDate, toDate: form.toDate, reason: form.reason.trim() });
  }
  return (
    <QueryState loading={types.isPending} error={types.error} onRetry={() => void types.refetch()} skeletons={1}>
      <Panel style={{ gap: 14 }}>
        <Select label="Type of leave" value={leaveTypeId} options={options} onChange={(v) => set({ leaveTypeId: v })} />
        <DateField label="From" value={form.fromDate} initial={today} onChange={(v) => set({ fromDate: v, toDate: form.toDate < v ? v : form.toDate })} />
        <DateField label="To" value={form.toDate} initial={form.fromDate} min={form.fromDate} onChange={(v) => set({ toDate: v })} />
        <Input label="Reason" placeholder="Why do you need leave?" multiline maxLength={LEAVE_REASON_MAX} showCount value={form.reason} onChangeText={(v) => set({ reason: v })} />
        <Problem text={problem ?? (apply.error ? messageOf(apply.error) : null)} />
        <Button title="Send request" icon="send" onPress={send} loading={apply.isPending} />
      </Panel>
    </QueryState>
  );
}

function Requests() {
  const client = useQueryClient();
  const leave = useQuery({ queryKey: teacherKeys.myLeave, queryFn: teacher.getMyStaffLeave });
  // whatever the answer, show the server's truth: the school may have decided it in the meantime
  const cancel = useMutation({ mutationFn: teacher.cancelStaffLeave, onSettled: () => client.invalidateQueries({ queryKey: teacherKeys.myLeave }) });
  const list = [...(leave.data ?? [])].sort((a, b) => b.leaveRequestId - a.leaveRequestId);
  return (
    <QueryState loading={leave.isPending} error={leave.error} onRetry={() => void leave.refetch()}>
      <Problem text={cancel.error ? messageOf(cancel.error) : null} />
      {list.length === 0 ? <EmptyPanel title="No leave requests" message="Your leave requests will show here." /> : null}
      {list.map((l) => (
        <Line
          key={l.leaveRequestId}
          title={l.leaveTypeName}
          subtitle={`${formatShort(l.fromDate)}${l.toDate !== l.fromDate ? ` – ${formatShort(l.toDate)}` : ''} · ${l.days} ${l.days === 1 ? 'day' : 'days'}`}
          right={<LeaveStatusChip status={l.status} />}
        >
          <Text variant="small">{l.reason}</Text>
          {l.decisionReason ? <Text variant="small">School: {l.decisionReason}</Text> : null}
          {l.status === 'Pending' ? (
            <Button
              title="Cancel request"
              variant="ghost"
              loading={cancel.isPending && cancel.variables === l.leaveRequestId}
              onPress={() => confirm('Cancel leave request?', 'You can ask again later.', 'Cancel request', () => cancel.mutate(l.leaveRequestId))}
            />
          ) : null}
        </Line>
      ))}
    </QueryState>
  );
}

export function TeacherMyLeave() {
  const dashboard = useTeacherDashboard(); // the SERVER's date
  return <MyLeave today={dashboard.data?.today} loading={dashboard.isPending} error={dashboard.error} retry={() => void dashboard.refetch()} />;
}

/** An employee's own leave (apply, follow, cancel): Teachers and Admission Staff. */
export function MyLeave({ today, loading, error, retry }: { today: string | undefined; loading: boolean; error: unknown; retry: () => void }) {
  const [tab, setTab] = useState<'apply' | 'status'>('apply');
  return (
    <Page title="My leave" subtitle="Apply and check status">
      <Segmented value={tab} onChange={setTab} options={[{ value: 'apply', label: 'Apply' }, { value: 'status', label: 'My requests' }]} />
      {tab === 'status' ? (
        <Requests />
      ) : (
        <QueryState loading={loading} error={error} onRetry={retry} skeletons={1}>
          {today ? <Apply today={today} sent={() => setTab('status')} /> : null}
        </QueryState>
      )}
    </Page>
  );
}
