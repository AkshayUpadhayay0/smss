import { useRouter, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import type { TeacherSection } from '../../api/teacher';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { ListRow } from '../../components/ListRow';
import { Text } from '../../components/Text';
import { classLabel } from '../../lib/format';
import { PlanNote } from '../lock/components';
import { useIsOpen } from '../lock/queries';
import { pendingCount, todayCounts } from './derive';
import { useClassToday, useStudentLeave } from './queries';
import { Panel } from '../../components/look/ui';

/**
 * Everything a class teacher does for ONE class: today's attendance, the report, the students and their leave.
 * The class screen shows it; a teacher with a single class gets it straight on Home.
 */
export function ClassWorkspace({ section, showName = false }: { section: TeacherSection; showName?: boolean }) {
  const router = useRouter();
  const go = (path: string) => router.push(path as Href);
  const open = useIsOpen();
  const today = useClassToday(section.sectionId, open('ATTENDANCE'));
  const leave = useStudentLeave(open('LEAVE'));
  const data = open('ATTENDANCE') ? today.data : undefined;
  const counts = data?.isMarked ? todayCounts(data) : null;
  const pending = leave.data ? pendingCount(leave.data, section.sectionId) : 0;
  const base = `/(teacher)/class/${section.sectionId}`;

  if (!open('ATTENDANCE') && !open('STUDENTS') && !open('LEAVE')) {
    return <PlanNote title={classLabel(section.className, section.sectionName) ?? 'Your class'} message="The class modules are not part of your school's current plan." />;
  }

  return (
    <Panel style={{ gap: 10 }}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          {showName ? (
            <>
              <Text variant="label">Class teacher</Text>
              <Text variant="title">{classLabel(section.className, section.sectionName) ?? 'Your class'}</Text>
            </>
          ) : null}
          {data ? (
            <Text variant="small">
              {data.rosterCount} {data.rosterCount === 1 ? 'student' : 'students'}
            </Text>
          ) : null}
        </View>
        {data ? data.isMarked ? <Chip label="Marked today" tone="success" icon="check" /> : <Chip label="Not marked today" tone="warning" icon="alert-circle" /> : null}
      </View>
      {counts ? (
        <Text variant="small">
          Today: {counts.present} present · {counts.absent} absent
        </Text>
      ) : null}
      {open('ATTENDANCE') && today.isError ? <Text variant="small">Today&apos;s attendance could not be loaded. Pull down to try again.</Text> : null}

      {open('ATTENDANCE') ? (
        <>
          <Button title={data?.isMarked ? "Update today's attendance" : "Mark today's attendance"} icon="check-square" onPress={() => go(`/(teacher)/mark-attendance/${section.sectionId}`)} />
          <ListRow title="Attendance report" subtitle="Month by month" icon="bar-chart-2" onPress={() => go(`${base}/report`)} />
        </>
      ) : null}
      {open('STUDENTS') ? <ListRow title="Students" subtitle="Roll number, name and gender" icon="users" onPress={() => go(`${base}/students`)} /> : null}
      {open('HOMEWORK') ? <ListRow title="Homework" subtitle="Publish and see homework" icon="book-open" onPress={() => router.navigate('/(teacher)/(tabs)/homework' as Href)} /> : null}
      {open('EXAMINATIONS') ? <ListRow title="Marks" subtitle="Enter exam marks" icon="award" onPress={() => router.navigate('/(teacher)/(tabs)/marks' as Href)} /> : null}
      {open('LEAVE') ? (
        <ListRow
          title="Student leave"
          subtitle={leave.isPending ? 'Checking…' : leave.isError ? 'Could not load. Open to retry.' : pending === 0 ? 'No requests waiting' : `${pending} request${pending === 1 ? '' : 's'} waiting for you`}
          icon="calendar"
          onPress={() => go(`${base}/leave`)}
        />
      ) : null}
    </Panel>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
});
