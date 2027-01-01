import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import * as daily from '../../../api/adminDaily';
import type { SaveEvent, SchoolEvent } from '../../../api/adminDaily';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatDayLong, formatMonthYear, monthRange, parts, shiftMonth, WEEKDAYS_SHORT } from '../../../lib/dates';
import { useSchoolAdminDashboard } from '../queries';
import { adminColors } from '../theme';
import { AdminScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../ui';
import { ErrorLine, LinkButton, Muted, TimeField, useAdminAction } from './parts';
import { eventProblem, eventsOn, eventWhen, monthCells } from './rules';

function EventForm({ event, day, done }: { event: SchoolEvent | null; day: string; done: () => void }) {
  const [form, setForm] = useState<SaveEvent>(() => ({
    eventTitle: event?.eventTitle ?? '',
    startDate: event?.startDate ?? day,
    endDate: event?.endDate ?? day,
    isAllDay: event?.isAllDay ?? true,
    startTime: event?.startTime?.slice(0, 5) ?? null,
    endTime: event?.endTime?.slice(0, 5) ?? null,
    eventCategoryId: event?.eventCategoryId ?? 0,
    description: event?.description ?? null,
  }));
  const [problem, setProblem] = useState<string | null>(null);
  const categories = useQuery({ queryKey: ['admin', 'event-categories'], queryFn: daily.getEventCategories });
  const save = useAdminAction((body: SaveEvent) => daily.saveEvent(event?.eventId ?? null, body));
  const set = (next: Partial<SaveEvent>) => setForm((f) => ({ ...f, ...next }));

  function submit() {
    const wrong = eventProblem(form);
    setProblem(wrong);
    if (wrong) return;
    save.mutate(
      { ...form, eventTitle: form.eventTitle.trim(), description: form.description?.trim() || null, startTime: form.isAllDay ? null : form.startTime, endTime: form.isAllDay ? null : form.endTime },
      { onSuccess: done },
    );
  }

  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Title" maxLength={200} value={form.eventTitle} onChangeText={(v) => set({ eventTitle: v })} />
      <Select label="Category" value={form.eventCategoryId || null} onChange={(v) => set({ eventCategoryId: v })} options={(categories.data ?? []).map((c) => ({ value: c.eventCategoryId, label: c.categoryName }))} />
      <DateField label="Starts" value={form.startDate} initial={day} onChange={(v) => set({ startDate: v, endDate: form.endDate < v ? v : form.endDate })} />
      <DateField label="Ends" value={form.endDate} initial={form.startDate} min={form.startDate} onChange={(v) => set({ endDate: v })} />
      <View style={styles.row}>
        <Text variant="label" style={{ flex: 1 }}>
          All day
        </Text>
        <Switch value={form.isAllDay} onValueChange={(v) => set({ isAllDay: v })} trackColor={{ true: adminColors.primary }} accessibilityLabel="All day" />
      </View>
      {form.isAllDay ? null : (
        <>
          <TimeField label="Start time" value={form.startTime ?? ''} onChange={(v) => set({ startTime: v })} />
          <TimeField label="End time" value={form.endTime ?? ''} onChange={(v) => set({ endTime: v })} />
        </>
      )}
      <Input label="Description" multiline maxLength={2000} value={form.description ?? ''} onChangeText={(v) => set({ description: v })} />
      <ErrorLine error={problem ?? save.error} />
      <Button title="Save event" onPress={submit} loading={save.isPending} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminCalendar() {
  const today = useSchoolAdminDashboard().data?.today;
  const [month, setMonth] = useState<{ year: number; month: number } | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [editing, setEditing] = useState<SchoolEvent | 'new' | null>(null);
  const close = useCallback(() => setEditing(null), []);
  useCloseOnBack(editing !== null, close);
  const shown = month ?? (today ? parts(today) : null);
  const events = useQuery({
    queryKey: ['admin', 'events', shown?.year, shown?.month],
    queryFn: () => {
      const range = monthRange(shown!.year, shown!.month);
      return daily.getEvents(range.from, range.to);
    },
    enabled: !!shown,
  });
  const remove = useAdminAction(daily.deleteEvent);
  const picked = day ?? today ?? null;
  const all = events.data ?? [];
  const listed = day ? eventsOn(day, all) : all;

  function move(by: number) {
    if (!shown) return;
    setMonth(shiftMonth(shown.year, shown.month, by));
    setDay(null);
  }

  return (
    <AdminScreen header={<PageHeader back title="Calendar" subtitle={shown ? formatMonthYear(shown.year, shown.month) : null} />} onRefresh={() => void events.refetch()}>
      {editing && picked ? (
        <EventForm event={editing === 'new' ? null : editing} day={picked} done={close} />
      ) : shown ? (
        <>
          <Panel style={{ gap: 4 }}>
            <View style={styles.row}>
              <LinkButton title="‹ Previous" onPress={() => move(-1)} />
              <View style={{ flex: 1 }} />
              <LinkButton title="Next ›" onPress={() => move(1)} />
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
                      <Text variant="label" color={on ? adminColors.onHeader : adminColors.ink}>
                        {parts(d).day}
                      </Text>
                      <View style={[styles.dot, count > 0 && { backgroundColor: on ? adminColors.onHeader : adminColors.pink }]} />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </Panel>
          <Button title="Add event" icon="plus" onPress={() => setEditing('new')} />
          <Text variant="heading" weight="bold" color={adminColors.ink} accessibilityRole="header">
            {day ? formatDayLong(day) : 'This month'}
          </Text>
          <ErrorLine error={remove.error} />
          <QueryState loading={events.isPending} error={events.error} onRetry={() => void events.refetch()}>
            {listed.length === 0 ? <Muted>No events.</Muted> : null}
            {listed.map((e) => (
              <Panel key={e.eventId} style={{ gap: 4 }}>
                <Text variant="body" weight="bold" color={adminColors.ink}>
                  {e.eventTitle}
                </Text>
                <Muted>
                  {e.categoryName} · {eventWhen(e)}
                </Muted>
                {e.description ? <Text variant="small">{e.description}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 20 }}>
                  <LinkButton title="Edit" onPress={() => setEditing(e)} />
                  <LinkButton title="Delete" color={adminColors.red} disabled={remove.isPending} onPress={() => confirm('Delete event?', e.eventTitle, 'Delete', () => remove.mutate(e.eventId))} />
                </View>
              </Panel>
            ))}
          </QueryState>
        </>
      ) : (
        <QueryState loading error={null} onRetry={() => {}}>
          {null}
        </QueryState>
      )}
    </AdminScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  week: { flexDirection: 'row' },
  cell: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 24 },
  day: { minHeight: 46, borderRadius: 12 },
  today: { borderWidth: 1.5, borderColor: adminColors.primary },
  on: { backgroundColor: adminColors.primary },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
