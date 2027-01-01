import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { messageOf } from '../../api/errors';
import * as student from '../../api/student';
import { Button } from '../../components/Button';
import { DateField } from '../../components/DateField';
import { Input } from '../../components/Input';
import { palette } from '../../components/look/theme';
import { AppScreen, confirm, Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Segmented } from '../../components/Segmented';
import { Select } from '../../components/Select';
import { Text } from '../../components/Text';
import { formatShort } from '../../lib/dates';
import { LeaveStatusChip } from './parts';
import { studentKeys, useDashboard, useLeaveTypes, useMyLeave } from './queries';
import { leaveProblem } from './rules';
import { useChildId } from './source';
import { YearBanner } from './YearBanner';
import { EmptyPanel, Line, StudentHeader, useTitle } from './ui';

function Problem({ text }: { text: string | null }) {
  return text ? (
    <Text variant="small" color={palette.red} accessibilityRole="alert">
      {text}
    </Text>
  ) : null;
}

function useRefreshLeave() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: studentKeys.leave });
    void client.invalidateQueries({ queryKey: studentKeys.dashboard });
  };
}

function Apply({ today, sent }: { today: string; sent: () => void }) {
  const types = useLeaveTypes();
  const refresh = useRefreshLeave();
  const [form, setForm] = useState({ leaveTypeId: null as number | null, fromDate: today, toDate: today, reason: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const options = (types.data ?? []).map((t) => ({ value: t.leaveTypeId, label: t.typeName }));
  // with only one kind of leave there is nothing to choose
  const leaveTypeId = form.leaveTypeId ?? (options.length === 1 ? options[0].value : null);
  const apply = useMutation({
    mutationFn: student.applyMyLeave,
    onSuccess: () => {
      refresh();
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
        <Input label="Reason" placeholder="Why do you need leave?" multiline maxLength={500} showCount value={form.reason} onChangeText={(v) => set({ reason: v })} />
        <Problem text={problem ?? (apply.error ? messageOf(apply.error) : null)} />
        <Button title="Send to class teacher" icon="send" onPress={send} loading={apply.isPending} />
      </Panel>
    </QueryState>
  );
}

function Status({ canCancel }: { canCancel: boolean }) {
  const leave = useMyLeave();
  const refresh = useRefreshLeave();
  // whatever the answer, show the server's truth: the teacher may have decided it in the meantime
  const cancel = useMutation({ mutationFn: student.cancelMyLeave, onSettled: refresh });
  const list = [...(leave.data ?? [])].sort((a, b) => b.leaveRequestId - a.leaveRequestId);
  return (
    <QueryState loading={leave.isPending} error={leave.error} onRetry={() => void leave.refetch()}>
      <Problem text={cancel.error ? messageOf(cancel.error) : null} />
      {list.length === 0 ? <EmptyPanel title="No leave requests" message={canCancel ? 'Your requests and their status show here.' : 'Leave requests and their status show here.'} /> : null}
      {list.map((l) => (
        <Line
          key={l.leaveRequestId}
          title={l.leaveTypeName}
          subtitle={`${formatShort(l.fromDate)}${l.toDate !== l.fromDate ? ` – ${formatShort(l.toDate)}` : ''} · ${l.days} ${l.days === 1 ? 'day' : 'days'}`}
          right={<LeaveStatusChip status={l.status} />}
        >
          <Text variant="small">{l.reason}</Text>
          {l.decisionReason ? <Text variant="small">Teacher: {l.decisionReason}</Text> : null}
          {canCancel && l.status === 'Pending' ? (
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

export function StudentLeaveScreen() {
  const title = useTitle();
  const child = !!useChildId(); // a parent cannot apply or cancel: the parent API has no such call
  const [picked, setTab] = useState<'apply' | 'status'>('apply');
  const tab = child ? 'status' : picked;
  const dashboard = useDashboard();
  const today = dashboard.data?.today;
  return (
    <AppScreen header={<StudentHeader title={title('leave')} subtitle={child ? 'Leave status' : 'Apply and check status'} />}>
      <YearBanner warningOnly />
      {child ? null : <Segmented value={tab} onChange={setTab} options={[{ value: 'apply', label: 'Apply' }, { value: 'status', label: 'Status' }]} />}
      {tab === 'status' ? (
        <Status canCancel={!child} />
      ) : (
        <QueryState loading={dashboard.isPending} error={dashboard.error} onRetry={() => void dashboard.refetch()} skeletons={1}>
          {today ? <Apply today={today} sent={() => setTab('status')} /> : null}
        </QueryState>
      )}
    </AppScreen>
  );
}
