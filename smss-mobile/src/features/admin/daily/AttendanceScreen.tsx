import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { getMySections, getSectionAttendance, submitAttendance, type SectionAttendance } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { MIN_TOUCH } from '../../../theme/tokens';
import { palette } from '../../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { ErrorLine, Muted, useAdminAction } from './parts';

const colorOf = (code: string) => (code === 'PRESENT' ? palette.green : code === 'ABSENT' ? palette.red : palette.violet);

function Roster({ data }: { data: SectionAttendance }) {
  const roster = data.students.filter((s) => s.onRoster);
  const fallback = (data.statuses.find((s) => s.statusCode === 'PRESENT') ?? data.statuses[0])?.attendanceStatusId ?? 0;
  // as on the web: everyone not yet marked starts as Present
  const [marks, setMarks] = useState<Record<string, number>>(() => Object.fromEntries(roster.map((s) => [s.studentId, s.attendanceStatusId ?? fallback])));
  const [saved, setSaved] = useState<string | null>(null);
  const submit = useAdminAction(() => submitAttendance({ sectionId: data.sectionId, date: data.date, records: roster.map((s) => ({ studentId: s.studentId, attendanceStatusId: marks[s.studentId] })) }));
  const locked = !data.canSubmit || submit.isPending;

  const set = (next: Record<string, number>) => {
    setMarks(next);
    setSaved(null);
    submit.reset();
  };

  if (roster.length === 0) return <Muted>This section has no active students.</Muted>;
  return (
    <>
      <Muted>
        {data.isMarked ? 'Already marked today. Saving again replaces it.' : 'Not marked yet.'}
        {data.canSubmit ? '' : ' It cannot be changed from here.'}
      </Muted>
      <Button title="Mark all present" icon="check-circle" variant="secondary" disabled={locked} onPress={() => set(Object.fromEntries(roster.map((s) => [s.studentId, fallback])))} />
      {roster.map((s) => (
        <Panel key={s.studentId} style={styles.student}>
          <Text variant="body" weight="semibold" color={palette.ink}>
            {s.fullName}
          </Text>
          <View style={styles.marks}>
            {data.statuses.map((st) => {
              const on = marks[s.studentId] === st.attendanceStatusId;
              return (
                <Pressable
                  key={st.attendanceStatusId}
                  disabled={locked}
                  onPress={() => set({ ...marks, [s.studentId]: st.attendanceStatusId })}
                  accessibilityRole="button"
                  accessibilityLabel={`${s.fullName}: ${st.statusName}`}
                  accessibilityState={{ selected: on, disabled: locked }}
                  style={[styles.mark, on && { backgroundColor: colorOf(st.statusCode), borderColor: colorOf(st.statusCode) }]}
                >
                  <Text variant="label" color={on ? palette.onHeader : palette.muted}>
                    {st.statusName}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Panel>
      ))}
      <Muted>{data.statuses.map((st) => `${st.statusName} ${roster.filter((s) => marks[s.studentId] === st.attendanceStatusId).length}`).join(' · ')}</Muted>
      <ErrorLine error={submit.error} />
      {saved ? (
        <Text variant="label" color={palette.green} accessibilityLiveRegion="polite">
          {saved}
        </Text>
      ) : null}
      <Button title="Save attendance" disabled={locked} loading={submit.isPending} onPress={() => submit.mutate(undefined, { onSuccess: (r) => setSaved(`Saved: ${r.present} present, ${r.absent} absent.`) })} />
    </>
  );
}

export function AdminAttendance() {
  const sections = useQuery({ queryKey: ['admin', 'markable'], queryFn: getMySections });
  const [picked, setPicked] = useState<number | null>(null);
  const sectionId = picked ?? sections.data?.sections[0]?.sectionId ?? null;
  // no background refetch: it must never overwrite marks that are not saved yet
  const roster = useQuery({ queryKey: ['admin', 'roster', sectionId], queryFn: () => getSectionAttendance(sectionId!), enabled: sectionId !== null, staleTime: Infinity, gcTime: 0 });
  const refresh = () => {
    void sections.refetch();
    void roster.refetch();
  };

  return (
    <AppScreen header={<PageHeader back title="Mark Attendance" subtitle={sections.data ? formatFull(sections.data.today) : null} />} onRefresh={refresh}>
      <QueryState loading={sections.isPending} error={sections.data ? null : sections.error} onRetry={refresh}>
        <Select
          label="Class and section"
          value={sectionId}
          onChange={setPicked}
          emptyText="No sections yet."
          options={(sections.data?.sections ?? []).map((s) => ({ value: s.sectionId, label: `${s.className} · ${s.sectionName}${s.markedToday ? ' (marked)' : ''}` }))}
        />
        {sectionId !== null ? (
          <QueryState loading={roster.isPending} error={roster.data ? null : roster.error} onRetry={refresh}>
            {/* a new roster from the server (pull to refresh, after a save) starts the form again */}
            {roster.data ? <Roster key={`${sectionId}-${roster.dataUpdatedAt}`} data={roster.data} /> : null}
          </QueryState>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  student: { gap: 10 },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mark: { flexGrow: 1, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1.5, borderColor: palette.divider, paddingHorizontal: 12 },
});
