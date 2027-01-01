import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import * as daily from '../../api/adminDaily';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { Icon, type IconName } from '../../components/Icon';
import { palette } from '../../components/look/theme';
import { AppScreen, Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { apiDayOfWeek, formatTime } from '../../lib/dates';
import { classLabel, initials } from '../../lib/format';
import { MIN_TOUCH } from '../../theme/tokens';
import { publishedText } from '../admin/daily/rules';
import { PlanNote } from '../lock/components';
import { useIsOpen } from '../lock/queries';
import { allLocked, TEACHER_HOME_FEATURES, type FeatureCode } from '../lock/rules';
import { EmptyPanel, Line, SectionTitle } from '../student/ui';
import { ClassWorkspace } from './ClassWorkspace';
import { NO_CLASS } from './copy';
import { classTileLabels, pendingCount, periodsForDay } from './derive';
import { useMySections, useMyTimetable, useStudentLeave, useTeacherDashboard } from './queries';

// Names the server uses in TeacherDashboard.partsUnavailable (see TeacherDashboardParts in smss-api).
const PART_STUDENTS = 'totalStudents';
const PART_FEES = 'feePending';
const PART_CLASS_TEACHER = 'classTeacherOf';

function Stat({ label, value, tone = palette.ink }: { label: string; value: number; tone?: string }) {
  return (
    <Panel style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="title" color={tone}>
        {value}
      </Text>
      <Text variant="small">{label}</Text>
    </Panel>
  );
}

interface Tile {
  title: string;
  icon: IconName;
  color: string;
  feature: FeatureCode;
  path: string;
}

export function TeacherHome() {
  const router = useRouter();
  const go = (path: string) => router.push(path as Href);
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
  const notices = useQuery({ queryKey: ['admin', 'my-notices'], queryFn: daily.getMyNotices, enabled: open('NOTICES') });
  const list = notices.data ?? [];
  const notice = list[0];
  const unread = list.some((n) => !n.isRead);

  // invalidate, not refetch: it leaves the queries of locked or unused parts alone
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['teacher'] });
    void client.invalidateQueries({ queryKey: ['admin', 'my-notices'] });
  };

  const unavailable = new Set(d?.partsUnavailable ?? []);
  // "My periods today" comes from the teacher's own weekly timetable, filtered by the weekday of the SERVER's date.
  const todayDow = d ? apiDayOfWeek(d.today) : null;
  const periods = d && timetable.data && todayDow !== null && todayDow <= 6 ? periodsForDay(timetable.data, todayDow) : [];
  const labels = classTileLabels(classes.length);
  const name = d?.profile.fullName ?? '';
  const role = d ? [classes.length ? 'Class Teacher' : d.profile.designationName, d.subjectsTaught.join(', ')].filter(Boolean).join(' · ') : null;

  // With one class a tile goes straight to it; with several it asks which.
  const classPage = (what: 'report' | 'students') => (classes.length === 1 ? `/(teacher)/class/${classes[0].sectionId}/${what}` : `/(teacher)/pick/${what}`);
  const tiles: Tile[] = [
    { title: 'Timetable', icon: 'clock', color: '#6D28D9', feature: 'TIMETABLE', path: '/(teacher)/timetable' },
    { title: 'Calendar', icon: 'calendar', color: '#C2410C', feature: 'CALENDAR', path: '/(teacher)/calendar' },
    { title: 'Notices', icon: 'bell', color: '#B45309', feature: 'NOTICES', path: '/(teacher)/notices' },
    ...(classes.length
      ? ([
          { title: 'Report', icon: 'bar-chart-2', color: '#0E7490', feature: 'ATTENDANCE', path: classPage('report') },
          { title: 'Students', icon: 'users', color: '#1D4ED8', feature: 'STUDENTS', path: classPage('students') },
        ] satisfies Tile[])
      : []),
    { title: 'Exams', icon: 'award', color: '#B91C1C', feature: 'EXAMINATIONS', path: '/(teacher)/(tabs)/marks' },
    { title: 'Assessments', icon: 'edit-2', color: '#047857', feature: 'ASSESSMENTS', path: '/(teacher)/assessments' },
    { title: 'My leave', icon: 'calendar', color: '#BE185D', feature: 'LEAVE', path: '/(teacher)/my-leave' },
  ];
  const shownTiles = tiles.filter((t) => open(t.feature));

  const header = (
    <View style={styles.header}>
      <Pressable onPress={() => go('/(teacher)/profile')} accessibilityRole="button" accessibilityLabel="Open your profile" style={styles.who}>
        <View style={styles.avatar}>
          <Text variant="heading" color={palette.primary}>
            {initials(name)}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title" color={palette.onHeader} accessibilityRole="header" numberOfLines={1}>
            Hello{name ? `, ${name.trim().split(/\s+/)[0]}` : ''}
          </Text>
          {role ? (
            <Text variant="small" color={palette.onHeader} numberOfLines={1}>
              {role}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {open('NOTICES') ? (
        <Pressable onPress={() => go('/(teacher)/notices')} accessibilityRole="button" accessibilityLabel={unread ? 'Notices, some unread' : 'Notices'} style={styles.bell}>
          <Icon name="bell" size={22} color={palette.onHeader} />
          {unread ? <View style={styles.dot} /> : null}
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <AppScreen header={header} onRefresh={refresh} refreshing={dashboard.isRefetching || timetable.isRefetching}>
      <QueryState loading={dashboard.isPending} error={dashboard.error} onRetry={refresh} skeletons={2}>
        {d ? (
          <>
            {/* My class(es). One class: no list, its actions are right here. */}
            {unavailable.has(PART_CLASS_TEACHER) ? (
              <EmptyPanel title="Your class-teacher details are unavailable right now." message="Pull down to try again." />
            ) : classes.length === 0 ? (
              <EmptyPanel title={NO_CLASS.title} message={NO_CLASS.message} />
            ) : classes.length === 1 ? (
              <ClassWorkspace key={classes[0].sectionId} section={classes[0]} showName />
            ) : (
              <>
                <SectionTitle>My Classes</SectionTitle>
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
                      <Panel style={styles.classRow}>
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text variant="heading" color={palette.ink}>
                            {label}
                          </Text>
                          {students ? <Text variant="small">{students}</Text> : null}
                          <View style={styles.chips}>
                            {marked === null ? null : marked ? <Chip label="Marked today" tone="success" icon="check" /> : <Chip label="Not marked today" tone="warning" icon="alert-circle" />}
                            {pending ? <Chip label={`${pending} leave pending`} tone="warning" icon="clock" /> : null}
                          </View>
                        </View>
                        <Icon name="chevron-right" size={20} color={palette.muted} />
                      </Panel>
                    </Pressable>
                  );
                })}
              </>
            )}

            {/* a number the server could not load (or that does not apply) is left out, never shown as 0 */}
            <View style={styles.stats}>
              {!unavailable.has(PART_STUDENTS) && d.totalStudents !== null ? <Stat label={labels.students} value={d.totalStudents} /> : null}
              {open('ATTENDANCE') && d.presentToday !== null && !d.notMarkedYet ? <Stat label="Present today" value={d.presentToday} tone={palette.green} /> : null}
              {open('ATTENDANCE') && d.absentToday !== null && !d.notMarkedYet ? <Stat label="Absent today" value={d.absentToday} tone={palette.red} /> : null}
              {open('FEES') && !unavailable.has(PART_FEES) && d.feePending !== null ? <Stat label={labels.fees} value={d.feePending} tone={palette.red} /> : null}
            </View>
            {open('ATTENDANCE') && d.unmarkedSections > 0 ? (
              <Text variant="small">
                {d.unmarkedSections} {d.unmarkedSections === 1 ? 'section is' : 'sections are'} not marked yet today
              </Text>
            ) : null}

            {shownTiles.length ? (
              <Panel style={styles.grid}>
                {shownTiles.map((t) => (
                  <Pressable key={t.title} style={styles.gridItem} onPress={() => go(t.path)} accessibilityRole="button" accessibilityLabel={t.title}>
                    <View style={[styles.gridIcon, { backgroundColor: t.color }]}>
                      <Icon name={t.icon} size={22} color={palette.onHeader} />
                    </View>
                    <Text variant="tab" color={palette.ink} style={{ textAlign: 'center' }}>
                      {t.title}
                    </Text>
                  </Pressable>
                ))}
              </Panel>
            ) : null}

            {open('TIMETABLE') ? (
              <>
                <SectionTitle>My periods today</SectionTitle>
                {timetable.isPending ? (
                  <EmptyPanel title="Loading…" />
                ) : timetable.isError ? (
                  <Button title="Retry" icon="refresh-cw" variant="secondary" onPress={() => void timetable.refetch()} />
                ) : periods.length === 0 ? (
                  <EmptyPanel title="No classes today." />
                ) : (
                  periods.map((p) => (
                    <Line
                      key={p.periodNumber}
                      lead={p.periodNumber}
                      title={`${p.subjectName} · ${p.sectionLabel}`}
                      subtitle={`${p.roomNo ? `Room ${p.roomNo} · ` : ''}${formatTime(p.startTime)} – ${formatTime(p.endTime)}`}
                    />
                  ))
                )}
              </>
            ) : null}

            {open('NOTICES') && notice ? (
              <>
                <SectionTitle>Notice board</SectionTitle>
                <Line icon="bell" color={palette.orange} title={notice.title} subtitle={publishedText(notice.publishedAt)} onPress={() => go('/(teacher)/notices')} />
              </>
            ) : null}

            {allLocked(open, TEACHER_HOME_FEATURES) ? <PlanNote title="Your home screen is ready" message="The other modules are not part of your school's current plan." /> : null}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TOUCH },
  avatar: { width: 48, height: 48, borderRadius: 16, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  bell: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: 14, backgroundColor: palette.onHeaderTint, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 10, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: palette.orange },
  classRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexGrow: 1, flexBasis: '40%', gap: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  gridItem: { width: '25%', alignItems: 'center', gap: 6 },
  gridIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
