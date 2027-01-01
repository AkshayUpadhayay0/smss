import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { SchoolEvent } from '../../api/student';
import { Icon } from '../../components/Icon';
import { palette } from '../../components/look/theme';
import { AppScreen, Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { formatDayLong, formatMonthYear, monthRange, parts, shiftMonth, WEEKDAYS_SHORT } from '../../lib/dates';
import { MIN_TOUCH } from '../../theme/tokens';
import { eventsOn, eventWhen, monthCells } from '../admin/daily/rules';
import { phoneToday, useDashboard, useEvents, useUpcomingEvents } from './queries';
import { useSource } from './source';
import { EmptyPanel, Line, SectionTitle, StudentHeader } from './ui';

export const EventLine = ({ event }: { event: SchoolEvent }) => <Line icon="calendar" color={event.colorHex} title={event.eventTitle} subtitle={`${eventWhen(event)} · ${event.categoryName}`} />;

export function StudentCalendar() {
  const dashboard = useDashboard();
  const guardian = !!useSource(); // a guardian has no server date: the phone's
  if (guardian) return <CalendarView today={phoneToday()} />;
  return <CalendarView today={dashboard.data?.today} loading={dashboard.isPending} error={dashboard.error} retry={() => void dashboard.refetch()} />;
}

/** The month grid and the events. `today` decides the month it opens on; loading / error / retry belong to wherever that date comes from. */
export function CalendarView({ today, loading = false, error = null, retry }: { today: string | undefined; loading?: boolean; error?: unknown; retry?: () => void }) {
  const [month, setMonth] = useState<{ year: number; month: number } | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const shown = month ?? (today ? parts(today) : null);
  const range = shown ? monthRange(shown.year, shown.month) : null;
  const events = useEvents(range?.from ?? '', range?.to ?? '', !!range);
  const upcoming = useUpcomingEvents();
  const all = events.data ?? [];
  const next = upcoming.data ?? [];

  function move(by: number) {
    if (!shown) return;
    setMonth(shiftMonth(shown.year, shown.month, by));
    setDay(null);
  }
  const refresh = () => {
    retry?.();
    void events.refetch();
    void upcoming.refetch();
  };

  return (
    <AppScreen header={<StudentHeader title="Calendar" subtitle={shown ? formatMonthYear(shown.year, shown.month) : null} />} onRefresh={refresh} refreshing={events.isRefetching}>
      <QueryState loading={loading || (!!range && events.isPending)} error={(error as Error | null) ?? events.error} onRetry={refresh}>
        {shown ? (
          <Panel style={{ gap: 4 }}>
            <View style={styles.week}>
              <Pressable onPress={() => move(-1)} accessibilityRole="button" accessibilityLabel="Previous month" style={styles.nav}>
                <Icon name="chevron-left" size={22} color={palette.ink} />
              </Pressable>
              <Text variant="heading" color={palette.ink} style={styles.title}>
                {formatMonthYear(shown.year, shown.month)}
              </Text>
              <Pressable onPress={() => move(1)} accessibilityRole="button" accessibilityLabel="Next month" style={styles.nav}>
                <Icon name="chevron-right" size={22} color={palette.ink} />
              </Pressable>
            </View>
            <View style={styles.week}>
              {WEEKDAYS_SHORT.map((d) => (
                <View key={d} style={styles.cell}>
                  <Text variant="tab">{d}</Text>
                </View>
              ))}
            </View>
            {monthCells(shown.year, shown.month).map((week, w) => (
              <View key={w} style={styles.week}>
                {week.map((d, i) => {
                  if (!d) return <View key={i} style={styles.cell} />;
                  const count = eventsOn(d, all).length;
                  const on = d === day;
                  return (
                    <Pressable
                      key={d}
                      style={[styles.cell, styles.day, d === today && styles.today, on && styles.on]}
                      onPress={() => setDay(on ? null : d)}
                      accessibilityRole="button"
                      accessibilityLabel={`${formatDayLong(d)}${count ? `, ${count} events` : ''}`}
                      accessibilityState={{ selected: on }}
                    >
                      <Text variant="label" color={on ? palette.onHeader : palette.ink}>
                        {parts(d).day}
                      </Text>
                      <View style={[styles.dot, count > 0 && { backgroundColor: on ? palette.onHeader : palette.pink }]} />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </Panel>
        ) : null}
        {day ? (
          <>
            <SectionTitle>{formatDayLong(day)}</SectionTitle>
            {eventsOn(day, all).length === 0 ? <EmptyPanel title="No events on this day." /> : null}
            {eventsOn(day, all).map((e) => (
              <EventLine key={e.eventId} event={e} />
            ))}
          </>
        ) : null}
        <SectionTitle>Upcoming events</SectionTitle>
        {upcoming.isError ? <EmptyPanel title="Upcoming events could not be loaded." message="Pull down to try again." /> : null}
        {upcoming.isSuccess && next.length === 0 ? <EmptyPanel title="No upcoming events." /> : null}
        {next.map((e) => (
          <EventLine key={e.eventId} event={e} />
        ))}
        <Text variant="small" style={{ textAlign: 'center' }}>
          {all.length} {all.length === 1 ? 'event' : 'events'} this month
        </Text>
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', alignItems: 'center' },
  nav: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 28 },
  day: { minHeight: 44, borderRadius: 12, borderWidth: 2, borderColor: 'transparent' },
  today: { borderColor: palette.primary },
  on: { backgroundColor: palette.primary, borderColor: palette.primary },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
