import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { EmptyState } from '../../components/EmptyState';
import { Icon } from '../../components/Icon';
import { HomeHeader } from '../../components/HomeHeader';
import { QueryState } from '../../components/QueryState';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { apiDayOfWeek, formatTime } from '../../lib/dates';
import { classLabel } from '../../lib/format';
import { colors, MIN_TOUCH, radii } from '../../theme/tokens';
import { PlanNote } from '../lock/components';
import { useIsOpen } from '../lock/queries';
import { allLocked, TEACHER_HOME_FEATURES } from '../lock/rules';
import { SectionHeader } from '../student/parts';
import { ClassWorkspace } from './ClassWorkspace';
import { NO_CLASS } from './copy';
import { classTileLabels, distinctSectionCount, pendingCount, periodsForDay } from './derive';
import { useMySections, useMyTimetable, useStudentLeave, useTeacherDashboard } from './queries';

// Names the server uses in TeacherDashboard.partsUnavailable (see TeacherDashboardParts in smss-api).
const PART_STUDENTS = 'totalStudents';
const PART_FEES = 'feePending';
const PART_CLASS_TEACHER = 'classTeacherOf';

function Tile({ icon, label, value }: { icon: 'users' | 'layers' | 'credit-card'; label: string; value: number }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={`${label}: ${value}`}>
      <Icon name={icon} size={18} color={colors.primaryText} />
      <Text variant="title" color={colors.ink}>
        {value}
      </Text>
      <Text variant="small">{label}</Text>
    </View>
  );
}

export function TeacherHome() {
  const router = useRouter();
  const go = (path: string) => router.navigate(path as Href);
  const client = useQueryClient();
  const open = useIsOpen();
  const dashboard = useTeacherDashboard();
  const timetable = useMyTimetable(open('TIMETABLE'));
  const d = dashboard.data;
  const classes = d?.classTeacherOf ?? [];
  // The list needs one answer for all classes; a single class reads its own (ClassWorkspace).
  const showsList = classes.length > 1;
  const mySections = useMySections(showsList && open('ATTENDANCE'));
  const leave = useStudentLeave(showsList && open('LEAVE'));

  // invalidate, not refetch: it leaves the queries of locked or unused parts alone
  const refresh = () => void client.invalidateQueries({ queryKey: ['teacher'] });

  const unavailable = new Set(d?.partsUnavailable ?? []);
  // "My periods today" comes from the teacher's own weekly timetable, filtered by the weekday of the SERVER's date.
  const todayDow = d ? apiDayOfWeek(d.today) : null;
  const periods = d && timetable.data && todayDow !== null && todayDow <= 6 ? periodsForDay(timetable.data, todayDow) : [];
  const sectionCount = open('TIMETABLE') && timetable.data ? distinctSectionCount(timetable.data) : null;
  const labels = classTileLabels(classes.length);

  return (
    <Screen onRefresh={refresh} refreshing={dashboard.isRefetching || timetable.isRefetching}>
      <HomeHeader subtitle={d?.profile.designationName ?? 'Teacher'} />

      <QueryState loading={dashboard.isPending} error={dashboard.error} onRetry={refresh} skeletons={2}>
        {d ? (
          <>
            {/* My class(es). One class: no list, its actions are right here. */}
            {unavailable.has(PART_CLASS_TEACHER) ? (
              <Card>
                <Text variant="small">Your class-teacher details are unavailable right now. Pull down to try again.</Text>
              </Card>
            ) : classes.length === 0 ? (
              <Card>
                <EmptyState title={NO_CLASS.title} message={NO_CLASS.message} icon="users" />
              </Card>
            ) : classes.length === 1 ? (
              <ClassWorkspace key={classes[0].sectionId} section={classes[0]} showName />
            ) : (
              <View style={{ gap: 10 }}>
                <SectionHeader title="My Classes" />
                {classes.map((section) => {
                  const ms = mySections.data?.sections.find((s) => s.sectionId === section.sectionId);
                  const pending = open('LEAVE') && leave.data ? pendingCount(leave.data, section.sectionId) : 0;
                  const label = classLabel(section.className, section.sectionName) ?? 'Your class';
                  const students = ms ? `${ms.rosterCount} ${ms.rosterCount === 1 ? 'student' : 'students'}` : null;
                  const marked = open('ATTENDANCE') && ms ? ms.markedToday : null;
                  return (
                    <Pressable
                      key={section.sectionId}
                      onPress={() => go(`/(teacher)/class/${section.sectionId}`)}
                      accessibilityRole="button"
                      accessibilityLabel={[label, students, marked === null ? null : marked ? 'marked today' : 'not marked today', pending ? `${pending} leave pending` : null].filter(Boolean).join(', ')}
                    >
                      <Card style={styles.classRow}>
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text variant="heading">{label}</Text>
                          {students ? <Text variant="small">{students}</Text> : null}
                          <View style={styles.chips}>
                            {marked === null ? null : marked ? <Chip label="Marked today" tone="success" icon="check" /> : <Chip label="Not marked today" tone="warning" icon="alert-circle" />}
                            {pending ? <Chip label={`${pending} leave pending`} tone="warning" icon="clock" /> : null}
                          </View>
                        </View>
                        <Icon name="chevron-right" size={20} color={colors.muted} />
                      </Card>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Tiles: a tile whose part the server could not load (or that does not apply) is hidden, never shown as 0 */}
            {(() => {
              const tiles: React.ReactNode[] = [];
              if (!unavailable.has(PART_STUDENTS) && d.totalStudents !== null) tiles.push(<Tile key="students" icon="users" label={labels.students} value={d.totalStudents} />);
              if (sectionCount !== null) tiles.push(<Tile key="sections" icon="layers" label="Sections you teach" value={sectionCount} />);
              if (open('FEES') && !unavailable.has(PART_FEES) && d.feePending !== null) tiles.push(<Tile key="fees" icon="credit-card" label={labels.fees} value={d.feePending} />);
              return tiles.length ? <View style={styles.tiles}>{tiles}</View> : null;
            })()}

            {/* My periods today */}
            {open('TIMETABLE') ? (
              <Card style={{ gap: 8 }}>
                <SectionHeader title="My periods today" />
                {timetable.isPending ? (
                  <Text variant="small">Loading…</Text>
                ) : timetable.isError ? (
                  <Button title="Retry" icon="refresh-cw" variant="secondary" onPress={() => void timetable.refetch()} />
                ) : periods.length === 0 ? (
                  <Text variant="small">No classes today.</Text>
                ) : (
                  periods.map((p) => (
                    <View key={p.periodNumber} style={styles.periodRow} accessible accessibilityLabel={`Period ${p.periodNumber}, ${p.subjectName}, ${p.sectionLabel}, ${formatTime(p.startTime)} to ${formatTime(p.endTime)}`}>
                      <View style={styles.num}>
                        <Text variant="label" weight="bold" color={colors.primaryText}>
                          {p.periodNumber}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text variant="heading" style={{ fontSize: 15 }}>
                          {p.subjectName}
                        </Text>
                        <Text variant="small">
                          {p.sectionLabel}
                          {p.roomNo ? ` · Room ${p.roomNo}` : ''}
                        </Text>
                      </View>
                      <Text variant="small" style={{ textAlign: 'right' }}>
                        {formatTime(p.startTime)}
                        {'\n'}
                        {formatTime(p.endTime)}
                      </Text>
                    </View>
                  ))
                )}
              </Card>
            ) : null}

            {allLocked(open, TEACHER_HOME_FEATURES) ? <PlanNote title="Your home screen is ready" message="The other modules are not part of your school's current plan." /> : null}
          </>
        ) : null}
      </QueryState>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '30%', minWidth: 100, gap: 4, padding: 12, borderRadius: radii.card, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  periodRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TOUCH + 8 },
  num: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  classRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
