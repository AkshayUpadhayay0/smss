import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { QueryState } from '../../components/QueryState';
import { AppScreen } from '../../components/look/ui';
import { Text } from '../../components/Text';
import { apiDayOfWeek, formatTime, WEEKDAYS_LONG, WEEKDAYS_SHORT } from '../../lib/dates';
import { colors, MIN_TOUCH, radii } from '../../theme/tokens';
import { useServerToday, useStudentYear, useTimetable } from './queries';
import { isBlocked } from './year';
import { YearBanner } from './YearBanner';
import { useChildId } from './source';
import { Line, StudentHeader, useTitle } from './ui';

const DAYS = [1, 2, 3, 4, 5, 6]; // Monday .. Saturday, as the API numbers them

export function StudentTimetable() {
  const timetable = useTimetable();
  const title = useTitle();
  const child = !!useChildId();
  const year = useStudentYear().data;
  const { today, query: dashboard } = useServerToday();
  const [picked, setPicked] = useState<number | null>(null);

  // Today's weekday comes from the SERVER's date. On a Sunday (no school day) start on Monday.
  const todayDow = today ? apiDayOfWeek(today) : null;
  const selected = picked ?? (todayDow !== null && todayDow <= 6 ? todayDow : 1);

  const rows = [...(timetable.data?.rows ?? [])].sort((a, b) => a.period.periodNumber - b.period.periodNumber);
  const dayRows = rows.map((r) => ({ period: r.period, entry: r.cells.find((c) => c.dayOfWeek === selected)?.entry ?? null }));
  const hasAny = dayRows.some((r) => r.entry !== null);
  const refresh = () => {
    void timetable.refetch();
    void dashboard.refetch();
  };

  return (
    <AppScreen header={<StudentHeader title={child ? title('timetable') : 'Timetable'} subtitle={year?.academicYearName ? `Academic year ${year.academicYearName}` : null} />} onRefresh={refresh} refreshing={timetable.isRefetching}>
      <YearBanner warningOnly />
      {isBlocked('timetable', year) ? null : (
      <>
      <View style={styles.days} accessibilityRole="tablist">
        {DAYS.map((d) => {
          const isSel = d === selected;
          const isToday = d === todayDow;
          return (
            <Pressable
              key={d}
              onPress={() => setPicked(d)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSel }}
              accessibilityLabel={`${WEEKDAYS_LONG[d - 1]}${isToday ? ', today' : ''}`}
              style={[styles.day, isSel && styles.daySelected, !isSel && isToday && styles.dayToday]}
            >
              <Text variant="label" color={isSel ? colors.onPrimary : isToday ? colors.primaryText : colors.inkSoft} weight={isSel ? 'bold' : 'semibold'}>
                {WEEKDAYS_SHORT[d - 1]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <QueryState
        loading={timetable.isPending || dashboard.isPending}
        error={timetable.error ?? dashboard.error}
        onRetry={refresh}
        empty={!hasAny ? { title: `No classes on ${WEEKDAYS_LONG[selected - 1]}`, message: 'Nothing is scheduled for this day.', icon: 'calendar' } : null}
      >
        {dayRows.map(({ period, entry }) => (
          <Line
            key={period.periodId}
            lead={period.periodNumber}
            title={entry ? entry.subjectName : 'No class'}
            subtitle={[entry?.employeeName, entry?.roomNo ? `Room ${entry.roomNo}` : null, `${formatTime(period.startTime)} – ${formatTime(period.endTime)}`].filter(Boolean).join(' · ')}
          />
        ))}
      </QueryState>
      </>
      )}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  days: { flexDirection: 'row', gap: 6 },
  day: { flex: 1, minHeight: MIN_TOUCH, borderRadius: radii.chip, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  daySelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayToday: { borderColor: colors.primary, borderWidth: 2 },
});
