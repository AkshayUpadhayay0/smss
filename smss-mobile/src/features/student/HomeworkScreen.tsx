import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Chip } from '../../components/Chip';
import { QueryState } from '../../components/QueryState';
import { AppScreen, Panel } from '../../components/look/ui';
import { Segmented } from '../../components/Segmented';
import { Text } from '../../components/Text';
import { diffDays, formatShort } from '../../lib/dates';
import { AttachmentButton, DueChip } from './parts';
import { useHomework, useServerToday, useStudentYear } from './queries';
import { isBlocked } from './year';
import { YearBanner } from './YearBanner';
import { useChildId } from './source';
import { StudentHeader, useTitle } from './ui';

type Tab = 'upcoming' | 'past';

export function StudentHomework() {
  const title = useTitle();
  const id = useChildId(); // a guardian is not the one who is "caught up"
  const [tab, setTab] = useState<Tab>('upcoming');
  const homework = useHomework();
  const year = useStudentYear().data;
  const { today, query: dashboard } = useServerToday();

  const all = homework.data ?? [];
  const list =
    today === undefined
      ? []
      : tab === 'upcoming'
        ? all.filter((h) => diffDays(h.dueDate, today) >= 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.homeworkId - b.homeworkId)
        : all.filter((h) => diffDays(h.dueDate, today) < 0).sort((a, b) => b.dueDate.localeCompare(a.dueDate) || b.homeworkId - a.homeworkId);

  const refresh = () => {
    void homework.refetch();
    void dashboard.refetch();
  };

  return (
    <AppScreen header={<StudentHeader title={title('homework')} subtitle={year?.academicYearName ? `Academic year ${year.academicYearName}` : null} />} onRefresh={refresh} refreshing={homework.isRefetching}>
      <YearBanner warningOnly />
      {isBlocked('homework', year) ? null : (
      <>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'upcoming', label: 'Upcoming' },
          { value: 'past', label: 'Past' },
        ]}
      />
      <QueryState
        loading={homework.isPending || dashboard.isPending}
        error={homework.error ?? dashboard.error}
        onRetry={refresh}
        empty={list.length === 0 ? (tab === 'upcoming' ? { title: 'No homework due', message: id ? undefined : 'You are all caught up.', icon: 'check-circle' } : { title: 'No past homework', icon: 'archive' }) : null}
      >
        {today
          ? list.map((h) => (
              <Panel key={h.homeworkId} style={styles.card}>
                <View style={styles.chips}>
                  <Chip label={h.subjectName} tone="primary" />
                  <DueChip dueDate={h.dueDate} today={today} />
                </View>
                <Text variant="heading">{h.title}</Text>
                {h.description ? <Text variant="body">{h.description}</Text> : null}
                <Text variant="small">
                  {h.teacherName} · Assigned {formatShort(h.assignedDate)}
                </Text>
                {h.hasAttachment ? <AttachmentButton homeworkId={h.homeworkId} fileName={h.attachmentFileName} /> : null}
              </Panel>
            ))
          : null}
      </QueryState>
      </>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
