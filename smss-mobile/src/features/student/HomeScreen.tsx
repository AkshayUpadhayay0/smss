import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Href } from 'expo-router';
import { Chip } from '../../components/Chip';
import { Icon, type IconName } from '../../components/Icon';
import { headerGradient, palette } from '../../components/look/theme';
import { AppScreen, Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { useSession } from '../../auth/session';
import { useChildren } from '../family/queries';
import { homeTimeLine } from '../../lib/busTimes';
import { diffDays, formatFull, formatShort, formatTime } from '../../lib/dates';
import { classLabel, initials } from '../../lib/format';
import { MIN_TOUCH } from '../../theme/tokens';
import { PlanNote } from '../lock/components';
import { useIsOpen } from '../lock/queries';
import { allLocked, STUDENT_HOME_FEATURES, type FeatureCode } from '../lock/rules';
import { EventLine } from './CalendarScreen';
import { MarkLine, newestFirst } from './MarksScreen';
import { DueChip, LeaveStatusChip } from './parts';
import { useCurrentChild, useDashboard, useHomework, useMarks, useMyBus, useNotices, useUnreadCount, useUpcomingEvents } from './queries';
import { pagePath, useChildId, useStudentNav, type Page } from './source';
import { EmptyPanel, Line, SectionTitle } from './ui';
import { YearBanner } from './YearBanner';

// `own`: only the student themselves has it. `child`: the feature a guardian's Results depends on (published exams, not class tests).
const TILES: { title: string; icon: IconName; color: string; page: Page; feature?: FeatureCode; own?: boolean; child?: FeatureCode }[] = [
  { title: 'My profile', icon: 'user', color: '#6D28D9', page: 'profile' },
  { title: 'ID card', icon: 'credit-card', color: '#1D4ED8', page: 'id-card', own: true },
  { title: 'Fees', icon: 'dollar-sign', color: '#047857', page: 'fees', feature: 'FEES' },
  { title: 'Leave', icon: 'calendar', color: '#BE185D', page: 'leave', feature: 'LEAVE' },
  { title: 'Calendar', icon: 'calendar', color: '#C2410C', page: 'calendar', feature: 'CALENDAR' },
  { title: 'Report cards', icon: 'file-text', color: '#0E7490', page: 'report-cards', feature: 'EXAMINATIONS' },
  { title: 'Results', icon: 'award', color: '#B91C1C', page: 'marks', feature: 'ASSESSMENTS', child: 'EXAMINATIONS' },
  { title: 'Attendance', icon: 'check-square', color: '#7E22CE', page: 'attendance', feature: 'ATTENDANCE' },
];

/** A guardian is looking at someone else's page, so the tile is not "My" profile. */
const tileLabel = (title: string, ofChild: boolean) => (ofChild && title === 'My profile' ? 'Profile' : title);

/** With more than one child: jump straight to a brother or sister. */
function Switcher({ current }: { current: string }) {
  const router = useRouter();
  const list = useChildren().data?.children ?? [];
  if (list.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.switcher} accessibilityLabel="Switch child" style={{ flexGrow: 0 }}>
      {list.map((c) => {
        const on = c.studentId === current;
        return (
          <Pressable key={c.studentId} onPress={() => router.replace(pagePath({ studentId: c.studentId }, 'home') as Href)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Show ${c.fullName}`} style={[styles.pill, on && styles.pillOn]}>
            <Text variant="label" color={on ? palette.onHeader : palette.ink}>
              {c.fullName.split(' ')[0]}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function StudentHome() {
  const router = useRouter();
  const nav = useStudentNav();
  const go = nav.go;
  const kid = useChildId();
  const child = useCurrentChild();
  const { user } = useSession();
  const open = useIsOpen();
  const dashboard = useDashboard();
  const homework = useHomework(open('HOMEWORK'));
  const unread = useUnreadCount();
  const marks = useMarks(open('ASSESSMENTS'));
  const showTests = !kid && open('ASSESSMENTS');
  const notices = useNotices(open('NOTICES'));
  const events = useUpcomingEvents(open('CALENDAR'));
  // The bus card's line: the approximate time when the school has set one. One request, no polling.
  const bus = useMyBus(false, open('LIVE_TRACKING'));
  const showBus = !kid && open('LIVE_TRACKING');
  const busLine = bus.data?.assigned ? homeTimeLine([...(bus.data.buses ?? []), ...(bus.data.scheduled ?? [])]) : null;

  const d = dashboard.data;
  const today = d?.today;
  const unreadCount = unread.data ?? d?.unreadNoticesCount ?? 0;
  const name = kid ? (child?.fullName ?? '') : (user?.displayName ?? '');
  const first = name.trim().split(/\s+/)[0] || 'there';
  const line = d ? [classLabel(d.profile.className, d.profile.sectionName), d.profile.rollNumber ? `Roll ${d.profile.rollNumber}` : null, d.profile.academicYearName].filter(Boolean).join(' · ') : null;
  const dueSoon = today ? (homework.data ?? []).filter((h) => diffDays(h.dueDate, today) >= 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.homeworkId - b.homeworkId).slice(0, 2) : [];
  const latestLeave = d?.recentLeave.length ? [...d.recentLeave].sort((a, b) => b.appliedAt.localeCompare(a.appliedAt))[0] : null;
  const latestMarks = newestFirst(marks.data ?? []).slice(0, 3);
  const notice = notices.data?.[0];
  const refresh = () => {
    void dashboard.refetch();
    if (open('HOMEWORK')) void homework.refetch();
    if (open('NOTICES')) {
      void unread.refetch();
      void notices.refetch();
    }
    if (showTests) void marks.refetch();
    if (open('CALENDAR')) void events.refetch();
  };

  const header = (
    <View style={styles.header}>
      {kid ? (
        <Pressable style={styles.bell} onPress={() => router.navigate('/(family)/(tabs)' as Href)} accessibilityRole="button" accessibilityLabel="Back to family">
          <Icon name="arrow-left" size={22} color={palette.onHeader} />
        </Pressable>
      ) : null}
      <Pressable style={styles.avatar} onPress={() => go('profile')} accessibilityRole="button" accessibilityLabel="Open the profile">
        <Text variant="body" weight="bold" color={palette.primary}>
          {initials(name)}
        </Text>
      </Pressable>
      <View style={styles.flex}>
        <Text variant="title" color={palette.onHeader} accessibilityRole="header" numberOfLines={1}>
          {kid ? name : `Hello, ${first}`}
        </Text>
        {line ? (
          <Text variant="small" color={palette.onHeader}>
            {line}
          </Text>
        ) : null}
      </View>
      {open('NOTICES') ? (
        <Pressable style={styles.bell} onPress={() => go('notices')} accessibilityRole="button" accessibilityLabel={unreadCount > 0 ? `Notices, ${unreadCount} unread` : 'Notices'}>
          <Icon name="bell" size={22} color={palette.onHeader} />
          {unreadCount > 0 ? <View style={styles.dot} /> : null}
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <AppScreen header={header} onRefresh={refresh} refreshing={dashboard.isRefetching}>
      {kid ? <Switcher current={kid} /> : null}
      <YearBanner warningOnly />
      <QueryState loading={dashboard.isPending} error={dashboard.error} onRetry={refresh} skeletons={2}>
        {d && today ? (
          <>
            {showBus ? <Line icon="map-pin" color={palette.orange} title="My bus" subtitle={busLine ?? 'See where your school bus is'} onPress={() => go('bus')} right={<Icon name="chevron-right" size={20} color={palette.muted} />} /> : null}

            {!open('ATTENDANCE') ? null : d.attendance ? (
              <Pressable onPress={() => go('attendance')} accessibilityRole="button" accessibilityLabel="Attendance details" style={styles.hero}>
                <Text variant="label" weight="bold" color={palette.onHeader}>
                  {kid ? 'Attendance, last 30 days' : 'Attendance this year'}
                </Text>
                <Text color={palette.onHeader} weight="bold" style={styles.percent}>
                  {d.attendance.presentPercentage === null ? 'Not marked' : `${d.attendance.presentPercentage}%`}
                </Text>
                <View style={styles.track}>
                  <View style={[styles.fill, { width: `${Math.max(0, Math.min(100, d.attendance.presentPercentage ?? 0))}%` }]} />
                </View>
                <Text variant="small" weight="semibold" color={palette.onHeader}>
                  Present {d.attendance.presentCount} · Absent {d.attendance.absentCount} · Total {d.attendance.totalMarkedDays} days
                </Text>
              </Pressable>
            ) : (
              <EmptyPanel title="Attendance is unavailable right now." message="Pull down to try again." />
            )}

            <Panel style={styles.grid}>
              {TILES.filter((t) => {
                if (kid && t.own) return false;
                const code = kid ? (t.child ?? t.feature) : t.feature;
                // a parent keeps Fees when it is locked: the receipts of what was already paid
                return !code || open(code) || (!!kid && code === 'FEES');
              }).map((t) => (
                <Pressable key={t.title} style={styles.gridItem} onPress={() => go(t.page)} accessibilityRole="button" accessibilityLabel={tileLabel(t.title, !!kid)}>
                  <View style={[styles.gridIcon, { backgroundColor: t.color }]}>
                    <Icon name={t.icon} size={24} color={palette.onHeader} />
                  </View>
                  <Text variant="tab" weight="semibold" color={palette.ink} style={styles.center}>
                    {tileLabel(t.title, !!kid)}
                  </Text>
                </Pressable>
              ))}
            </Panel>

            {open('TIMETABLE') ? (
              <>
                <SectionTitle>{"Today's classes"}</SectionTitle>
                {d.todayClasses.length === 0 ? <EmptyPanel title="No classes today." /> : null}
                {d.todayClasses.map((c) => (
                  <Line
                    key={c.periodNumber}
                    lead={c.periodNumber}
                    title={c.subjectName}
                    subtitle={`${c.teacherName ? `${c.teacherName} · ` : ''}${formatTime(c.startTime)} – ${formatTime(c.endTime)}`}
                    right={c.status === 'InProgress' ? <Chip label="Now" tone="primary" icon="play-circle" /> : c.status === 'Completed' ? <Chip label="Done" tone="success" icon="check" /> : undefined}
                  />
                ))}
              </>
            ) : null}

            {open('HOMEWORK') ? (
              <>
                <SectionTitle>Homework due</SectionTitle>
                {homework.isError ? <EmptyPanel title="Homework could not be loaded." message="Pull down to try again." /> : null}
                {homework.isSuccess && dueSoon.length === 0 ? <EmptyPanel title="Nothing due." /> : null}
                {dueSoon.map((h) => (
                  <Line key={h.homeworkId} icon="book-open" color={palette.violet} title={h.title} subtitle={h.subjectName} right={<DueChip dueDate={h.dueDate} today={today} />} onPress={() => go('homework')} />
                ))}
              </>
            ) : null}

            {showTests ? (
              <>
                <SectionTitle>My test results</SectionTitle>
                {marks.isError ? <EmptyPanel title="Results could not be loaded." message="Pull down to try again." /> : null}
                {marks.isSuccess && latestMarks.length === 0 ? <EmptyPanel title="No test results yet." /> : null}
                {latestMarks.map((m) => (
                  <MarkLine key={m.assessmentId} mark={m} />
                ))}
              </>
            ) : null}

            {open('LEAVE') ? (
              <>
                <SectionTitle>Leave status</SectionTitle>
                {latestLeave ? (
                  <Line
                    title={latestLeave.leaveTypeName}
                    subtitle={`${formatShort(latestLeave.fromDate)}${latestLeave.toDate !== latestLeave.fromDate ? ` – ${formatShort(latestLeave.toDate)}` : ''}`}
                    right={<LeaveStatusChip status={latestLeave.status} />}
                    onPress={() => go('leave')}
                  />
                ) : (
                  <EmptyPanel title="No leave requests." />
                )}
              </>
            ) : null}

            {open('NOTICES') ? (
              <>
                <SectionTitle>Notice board</SectionTitle>
                {notices.isError ? <EmptyPanel title="Notices could not be loaded." message="Pull down to try again." /> : null}
                {notices.isSuccess && !notice ? <EmptyPanel title="No notices." /> : null}
                {notice ? <Line icon="bell" color={palette.orange} title={notice.title} subtitle={formatFull(notice.publishedAt)} onPress={() => nav.openNotice(notice.noticeId)} /> : null}
              </>
            ) : null}

            {open('CALENDAR') ? (
              <>
                <SectionTitle>Upcoming events</SectionTitle>
                {events.isError ? <EmptyPanel title="Events could not be loaded." message="Pull down to try again." /> : null}
                {events.isSuccess && events.data.length === 0 ? <EmptyPanel title="No upcoming events." /> : null}
                {(events.data ?? []).slice(0, 3).map((e) => (
                  <EventLine key={e.eventId} event={e} />
                ))}
              </>
            ) : null}

            {allLocked(open, STUDENT_HOME_FEATURES) ? <PlanNote title="That is everything for now" message="New things your school shares with you will appear here." /> : null}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 18, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, gap: 2 },
  bell: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: 14, backgroundColor: palette.onHeaderTint, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: '#FDE047' },
  hero: { borderRadius: 22, padding: 18, gap: 8, backgroundColor: palette.headerStart, backgroundImage: headerGradient },
  percent: { fontSize: 36, lineHeight: 44 },
  track: { height: 10, borderRadius: 5, backgroundColor: palette.onHeaderTint, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, backgroundColor: palette.surface },
  switcher: { gap: 8 },
  pill: { minHeight: MIN_TOUCH, paddingHorizontal: 16, borderRadius: 999, backgroundColor: palette.surface, justifyContent: 'center' },
  pillOn: { backgroundColor: palette.primary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, paddingHorizontal: 8 },
  gridItem: { width: '25%', alignItems: 'center', gap: 6 },
  gridIcon: { width: 52, height: 52, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
