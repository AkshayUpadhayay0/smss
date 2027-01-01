import { useRouter, type Href } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSession } from '../../auth/session';
import { Chip } from '../../components/Chip';
import { Icon } from '../../components/Icon';
import { palette } from '../../components/look/theme';
import { AppScreen, Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { formatFull } from '../../lib/dates';
import { initials } from '../../lib/format';
import { useIsOpen } from '../lock/queries';
import { EventLine } from '../student/CalendarScreen';
import { useNotices, useUpcomingEvents } from '../student/queries';
import { pagePath, useStudentNav } from '../student/source';
import { EmptyPanel, Line, SectionTitle } from '../student/ui';
import { useChildren } from './queries';
import { cardChip, classLabel, rupees } from './rules';

/** The parent's home: what is due, one card per linked child (even with one), the latest notice and the next events. Reads only /api/Family. */
export function FamilyHome() {
  const router = useRouter();
  const nav = useStudentNav();
  const { user } = useSession();
  const open = useIsOpen();
  const children = useChildren();
  const notices = useNotices(open('NOTICES'));
  const events = useUpcomingEvents(open('CALENDAR'));
  const data = children.data;
  const notice = notices.data?.[0];
  const child = (studentId: string, page: 'home' | 'fees') => router.push(pagePath({ studentId }, page) as Href);
  const refresh = () => {
    void children.refetch();
    if (open('NOTICES')) void notices.refetch();
    if (open('CALENDAR')) void events.refetch();
  };

  const header = (
    <View style={styles.header}>
      <Text variant="title" color={palette.onHeader} accessibilityRole="header">
        Your family
      </Text>
      <Text variant="small" color={palette.onHeader}>
        {[user?.displayName, user?.schoolName].filter(Boolean).join(' · ')}
      </Text>
    </View>
  );

  return (
    <AppScreen header={header} onRefresh={refresh} refreshing={children.isRefetching}>
      <QueryState loading={children.isPending} error={children.error} onRetry={() => void children.refetch()}>
        {data && data.children.length === 0 ? <EmptyPanel title="No children linked" message="No children are linked to your account yet. If this is not right, please contact the school." /> : null}
        {data && data.children.length > 0 ? (
          <>
            {open('FEES') ? (
              data.feeTile.allPaid ? (
                <Line icon="check-circle" color={palette.green} title="Fees: paid" subtitle="Nothing is due right now for any of your children." />
              ) : (
                <>
                  <Panel style={styles.due}>
                    <Text variant="heading" weight="bold" color={palette.onHeader}>
                      Fees due now: {rupees(data.feeTile.totalDueNow)}
                    </Text>
                    {(data.feeTile.totalEarlierYears ?? 0) > 0 ? (
                      <Text variant="small" color={palette.onHeader}>
                        Outstanding from earlier years: {rupees(data.feeTile.totalEarlierYears ?? 0)}
                      </Text>
                    ) : null}
                    {data.feeTile.children.map((c) => (
                      <Pressable key={c.studentId} onPress={() => child(c.studentId, 'fees')} accessibilityRole="button" accessibilityLabel={`${c.fullName}, ${rupees(c.dueNow)} due. View fees`} style={styles.dueRow}>
                        <Text color={palette.onHeader} style={styles.flex}>
                          {c.fullName}: {rupees(c.dueNow)}
                          {(c.earlierYears ?? 0) > 0 ? ` + ${rupees(c.earlierYears ?? 0)} from earlier years` : ''} · tap to view
                        </Text>
                        <Icon name="chevron-right" size={18} color={palette.onHeader} />
                      </Pressable>
                    ))}
                  </Panel>
                </>
              )
            ) : null}

            <SectionTitle>Your children</SectionTitle>
            {data.children.map((c) => {
              const chip = cardChip(c);
              const showChip = !!c.chipState || open('ATTENDANCE'); // today's attendance, unless the chip says the child has left or passed out
              return (
                <Pressable key={c.studentId} onPress={() => child(c.studentId, 'home')} accessibilityRole="button" accessibilityLabel={`${c.fullName}, ${classLabel(c)}${showChip ? `, ${chip.label}` : ''}`}>
                  <Panel style={styles.card}>
                    <View style={styles.avatar}>
                      <Text weight="bold" color={palette.primary}>
                        {initials(c.fullName)}
                      </Text>
                    </View>
                    <View style={styles.flex}>
                      <Text variant="heading" weight="bold" color={palette.ink}>
                        {c.fullName}
                      </Text>
                      <Text variant="small" color={palette.muted}>
                        {c.studentId} · {classLabel(c)}
                      </Text>
                      {c.yearNotice ? <Text variant="small" color={palette.amber}>{c.yearNotice}</Text> : null}
                      <View style={styles.chips}>
                        {showChip ? <Chip label={chip.label} tone={chip.tone} /> : null}
                        {open('FEES') ? (c.feeDueNow > 0 ? <Chip label={`Fee due ${rupees(c.feeDueNow)}`} tone="danger" /> : <Chip label="No fee due" tone="success" />) : null}
                        {open('FEES') && (c.feeEarlierYears ?? 0) > 0 ? <Chip label={`Earlier years ${rupees(c.feeEarlierYears ?? 0)}`} tone="danger" /> : null}
                      </View>
                    </View>
                    <Icon name="chevron-right" size={20} color={palette.muted} />
                  </Panel>
                </Pressable>
              );
            })}
          </>
        ) : null}

        {open('NOTICES') ? (
          <>
            <SectionTitle>Latest notice</SectionTitle>
            {notices.isError ? <EmptyPanel title="Notices could not be loaded." message="Pull down to try again." /> : null}
            {notices.isSuccess && !notice ? <EmptyPanel title="No notices." /> : null}
            {notice ? (
              <Line
                icon="bell"
                color={palette.orange}
                title={notice.title}
                subtitle={formatFull(notice.publishedAt.slice(0, 10))}
                right={notice.isRead ? undefined : <Chip label="New" tone="primary" />}
                onPress={() => nav.openNotice(notice.noticeId)}
              />
            ) : null}
          </>
        ) : null}

        {open('CALENDAR') ? (
          <>
            <SectionTitle>Upcoming events</SectionTitle>
            {events.isError ? <EmptyPanel title="Events could not be loaded." message="Pull down to try again." /> : null}
            {events.isSuccess && events.data.length === 0 ? <EmptyPanel title="No upcoming events." /> : null}
            {(events.data ?? []).map((e) => (
              <EventLine key={e.eventId} event={e} />
            ))}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  header: { gap: 2 },
  flex: { flex: 1, gap: 2 },
  due: { backgroundColor: palette.red, gap: 4 },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 52, height: 52, borderRadius: 18, backgroundColor: palette.tint, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
});
