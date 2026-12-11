import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { messageOf } from '../../api/errors';
import { decideLeave, type StudentLeaveRequest } from '../../api/teacher';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { Icon } from '../../components/Icon';
import { Input } from '../../components/Input';
import { QueryState } from '../../components/QueryState';
import { Screen } from '../../components/Screen';
import { Segmented } from '../../components/Segmented';
import { Text } from '../../components/Text';
import { formatShort } from '../../lib/dates';
import { classLabel } from '../../lib/format';
import { colors, radii } from '../../theme/tokens';
import { LeaveStatusChip } from '../student/parts';
import { NO_CLASS } from './copy';
import { splitLeave } from './derive';
import { teacherKeys, useClassLeave, useStudentLeave, useTeacherDashboard } from './queries';
import { LEAVE_REASON_MAX } from './rules';

function dates(l: StudentLeaveRequest): string {
  return l.fromDate === l.toDate ? formatShort(l.fromDate) : `${formatShort(l.fromDate)} – ${formatShort(l.toDate)}`;
}

function LeaveCard({ leave }: { leave: StudentLeaveRequest }) {
  const client = useQueryClient();
  const pending = leave.status.trim().toLowerCase() === 'pending';
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);

  const decide = useMutation({
    mutationFn: (body: { decision: 'Approve' | 'Reject'; decisionReason?: string }) => decideLeave(leave.leaveRequestId, body),
    onSuccess: () => {
      setRejecting(false);
      void client.invalidateQueries({ queryKey: teacherKeys.leave });
    },
  });

  function confirmReject() {
    const text = reason.trim();
    if (!text) {
      setReasonError('A reason is required to reject a request.');
      return;
    }
    setReasonError(null);
    decide.mutate({ decision: 'Reject', decisionReason: text });
  }

  return (
    <Card style={{ gap: 8 }}>
      <View style={styles.between}>
        <View style={{ flex: 1 }}>
          <Text variant="heading">{leave.studentName}</Text>
          <Text variant="small">{classLabel(leave.className, leave.sectionName)}</Text>
        </View>
        <LeaveStatusChip status={leave.status} />
      </View>
      <View style={styles.chips}>
        <Chip label={leave.leaveTypeName} tone="primary" />
        <Chip label={`${dates(leave)} · ${leave.days} day${leave.days === 1 ? '' : 's'}`} tone="neutral" icon="calendar" />
      </View>
      <Text variant="body">{leave.reason}</Text>

      {!pending && (leave.decisionReason || leave.decidedByName) ? (
        <Text variant="small">
          {leave.decidedByName ? `Decided by ${leave.decidedByName}` : 'Decided'}
          {leave.decisionReason ? `: ${leave.decisionReason}` : ''}
        </Text>
      ) : null}

      {decide.isError ? (
        <View style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="assertive">
          <Icon name="alert-circle" size={18} color={colors.danger} />
          <Text variant="small" color={colors.danger} style={{ flex: 1 }}>
            {messageOf(decide.error)}
          </Text>
        </View>
      ) : null}

      {pending && !rejecting ? (
        <View style={styles.actions}>
          <Button title="Approve" icon="check" onPress={() => decide.mutate({ decision: 'Approve' })} loading={decide.isPending} style={{ flex: 1 }} />
          <Button title="Reject" icon="x" variant="danger" onPress={() => setRejecting(true)} disabled={decide.isPending} style={{ flex: 1 }} />
        </View>
      ) : null}

      {pending && rejecting ? (
        <View style={{ gap: 10 }}>
          <Input
            label="Reason for rejecting (required)"
            value={reason}
            onChangeText={(t) => {
              setReason(t);
              if (reasonError) setReasonError(null);
            }}
            multiline
            maxLength={LEAVE_REASON_MAX}
            showCount
            error={reasonError}
            editable={!decide.isPending}
          />
          <View style={styles.actions}>
            <Button title="Confirm reject" icon="x" variant="danger" onPress={confirmReject} loading={decide.isPending} style={{ flex: 1 }} />
            <Button
              title="Cancel"
              variant="secondary"
              onPress={() => {
                setRejecting(false);
                setReason('');
                setReasonError(null);
              }}
              disabled={decide.isPending}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

type Tab = 'pending' | 'decided';

interface LeaveListProps {
  query: ReturnType<typeof useStudentLeave>;
  subtitle?: string;
  /** Set on the one-class screen (it sits above the tabs). */
  onBack?: () => void;
  /** Shown instead of the usual empty text when there is nothing at all (a teacher with no class). */
  nothing?: { title: string; message: string } | null;
}

/** The Pending / Decided list, for the tab (every class) and for one class. ONE request without a status filter, split here. */
function LeaveList({ query: leave, subtitle, onBack, nothing }: LeaveListProps) {
  const [tab, setTab] = useState<Tab>('pending');
  const { pending, decided } = splitLeave(leave.data ?? []);
  const list = tab === 'pending' ? pending : decided;
  return (
    <Screen title="Student leave" subtitle={subtitle} onBack={onBack} edges={onBack ? ['top', 'left', 'right', 'bottom'] : undefined} onRefresh={() => void leave.refetch()} refreshing={leave.isRefetching}>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pending', label: `Pending${pending.length ? ` (${pending.length})` : ''}` },
          { value: 'decided', label: 'Decided' },
        ]}
      />
      <QueryState
        loading={leave.isPending}
        error={leave.error}
        onRetry={() => void leave.refetch()}
        empty={
          list.length === 0
            ? nothing && pending.length === 0 && decided.length === 0
              ? { ...nothing, icon: 'users' }
              : tab === 'pending'
                ? { title: 'No requests waiting', message: onBack ? 'Leave requests from the students of this class show up here.' : 'Leave requests from the students of your own classes show up here.', icon: 'check-circle' }
                : { title: 'Nothing decided yet', icon: 'archive' }
            : null
        }
      >
        {list.map((l) => (
          <LeaveCard key={l.leaveRequestId} leave={l} />
        ))}
      </QueryState>
    </Screen>
  );
}

/** The Leave tab: every class this teacher is class teacher of. */
export function TeacherLeave() {
  const leave = useStudentLeave();
  const dashboard = useTeacherDashboard();
  const d = dashboard.data;
  const noClass = !!d && d.classTeacherOf.length === 0 && !d.partsUnavailable.includes('classTeacherOf');
  return <LeaveList query={leave} nothing={noClass ? NO_CLASS : null} />;
}

/** One class's leave requests, opened from inside the class. */
export function ClassLeave({ sectionId, label, onBack }: { sectionId: number; label: string; onBack: () => void }) {
  const leave = useClassLeave(sectionId);
  return <LeaveList query={leave} subtitle={label} onBack={onBack} />;
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actions: { flexDirection: 'row', gap: 10 },
  error: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: radii.input, backgroundColor: colors.dangerTint },
});
