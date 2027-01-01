import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { palette } from '../../components/look/theme';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { apiDayOfWeek, formatDayLong, formatTime, WEEKDAYS_LONG, WEEKDAYS_SHORT } from '../../lib/dates';
import { MIN_TOUCH, radii } from '../../theme/tokens';
import { Line } from '../student/ui';
import { distinctSectionCount, periodsForDay, teachingOptions } from './derive';
import { Page } from './Page';
import { useMyTimetable, useTeacherDashboard } from './queries';

const DAYS = [1, 2, 3, 4, 5, 6]; // Monday .. Saturday, as the API numbers them

/** The teacher's own week, one day at a time, opening on the SERVER's weekday (Monday on a Sunday). */
export function TeacherTimetable() {
  const timetable = useMyTimetable();
  const dashboard = useTeacherDashboard();
  const today = dashboard.data?.today;
  const todayDow = today ? apiDayOfWeek(today) : null;
  const [picked, setPicked] = useState<number | null>(null);
  const day = picked ?? (todayDow !== null && todayDow <= 6 ? todayDow : 1);
  const periods = periodsForDay(timetable.data, day);
  const subjects = [...new Set(teachingOptions(timetable.data).flatMap((s) => s.subjects.map((x) => x.subjectName)))];
  const sections = distinctSectionCount(timetable.data);
  const refresh = () => {
    void timetable.refetch();
    void dashboard.refetch();
  };

  return (
    <Page
      title="My timetable"
      subtitle={timetable.data && sections ? `${subjects.join(', ')} · ${sections} ${sections === 1 ? 'section' : 'sections'}` : null}
      onRefresh={refresh}
      refreshing={timetable.isRefetching}
    >
      <View style={styles.days} accessibilityRole="tablist">
        {DAYS.map((d) => {
          const on = d === day;
          return (
            <Pressable
              key={d}
              onPress={() => setPicked(d)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${WEEKDAYS_LONG[d - 1]}${d === todayDow ? ', today' : ''}`}
              style={[styles.day, d === todayDow && styles.today, on && styles.on]}
            >
              <Text variant="label" color={on ? palette.onHeader : palette.ink}>
                {WEEKDAYS_SHORT[d - 1]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {today && day === todayDow ? <Text variant="small">{formatDayLong(today)}</Text> : null}
      <QueryState
        loading={timetable.isPending || dashboard.isPending}
        error={timetable.error ?? dashboard.error}
        onRetry={refresh}
        empty={periods.length === 0 ? { title: `No classes on ${WEEKDAYS_LONG[day - 1]}`, message: 'Nothing is scheduled for this day.', icon: 'calendar' } : null}
      >
        {periods.map((p) => (
          <Line
            key={p.periodNumber}
            lead={p.periodNumber}
            title={`${p.subjectName} · ${p.sectionLabel}`}
            subtitle={`${p.roomNo ? `Room ${p.roomNo} · ` : ''}${formatTime(p.startTime)} – ${formatTime(p.endTime)}`}
          />
        ))}
      </QueryState>
    </Page>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, minHeight: MIN_TOUCH, borderRadius: radii.chip, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface, borderWidth: 2, borderColor: 'transparent' },
  today: { borderColor: palette.primary },
  on: { backgroundColor: palette.primary, borderColor: palette.primary },
});
