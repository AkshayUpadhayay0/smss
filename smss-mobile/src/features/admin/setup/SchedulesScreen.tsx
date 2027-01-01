import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { formatTime } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, TimeField, useAdminAction } from '../daily/parts';
import { useSeed } from '../exams/parts';
import { Heading, useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { useUnsaved, useYearPick, YearSelect } from './parts';
import { DAYS, hasDuplicateLines, slotError, slotName, toSlotRequest, type SlotForm } from './rules';

function SlotEditor({ scheduleId, slot, done }: { scheduleId: number; slot: api.Slot | null; done: () => void }) {
  const [form, setForm] = useState<SlotForm>({
    slotType: slot?.slotType ?? 'PERIOD',
    periodNumber: slot?.periodNumber == null ? '' : String(slot.periodNumber),
    label: slot?.label ?? '',
    startTime: slot?.startTime.slice(0, 5) ?? '',
    endTime: slot?.endTime.slice(0, 5) ?? '',
  });
  const set = (p: Partial<SlotForm>) => setForm((f) => ({ ...f, ...p }));
  const save = useAdminAction(() => api.saveSlot(scheduleId, slot?.periodId ?? null, toSlotRequest(form)));
  const problem = slotError(form);
  useCloseOnBack(true, done);
  return (
    <Panel style={{ gap: 12 }}>
      <Segmented options={[{ value: 'PERIOD', label: 'Period' }, { value: 'BREAK', label: 'Break' }]} value={form.slotType} onChange={(slotType) => set({ slotType })} />
      {form.slotType === 'PERIOD' ? <Input label="Number" keyboardType="number-pad" maxLength={2} value={form.periodNumber} onChangeText={(periodNumber) => set({ periodNumber })} /> : null}
      <Input label={form.slotType === 'BREAK' ? 'Label' : 'Label (optional)'} maxLength={30} value={form.label} onChangeText={(label) => set({ label })} />
      <TimeField label="Start" value={form.startTime} onChange={(startTime) => set({ startTime })} />
      <TimeField label="End" value={form.endTime} onChange={(endTime) => set({ endTime })} />
      {problem ? <Muted>{problem}</Muted> : null}
      <ErrorLine error={save.error} />
      <Button title={slot ? 'Save slot' : 'Add slot'} disabled={!!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function Schedules() {
  const list = useLookup(['setup-schedules'], api.getSchedules);
  const [name, setName] = useState('');
  const [copyFrom, setCopyFrom] = useState(0);
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const [slot, setSlot] = useState<{ scheduleId: number; slot: api.Slot | null } | null>(null);
  const create = useAdminAction(() => api.createSchedule(name.trim(), copyFrom || null));
  const act = useAdminAction((run: () => Promise<unknown>) => run());
  if (slot) return <SlotEditor scheduleId={slot.scheduleId} slot={slot.slot} done={() => setSlot(null)} />;
  const schedules = list.data ?? [];
  return (
    <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
      <Muted>A bell schedule is a set of periods and breaks. Most schools need only the default one.</Muted>
      {schedules.length ? null : <Muted>No bell schedule yet. The first one you create becomes the default.</Muted>}
      <ErrorLine error={act.error} />
      {schedules.map((s) => (
        <Panel key={s.scheduleId} style={{ gap: 6 }}>
          {renaming?.id === s.scheduleId ? (
            <>
              <Input label="Schedule name" maxLength={60} value={renaming.name} onChangeText={(v) => setRenaming({ id: s.scheduleId, name: v })} />
              <Button title="Save name" disabled={!renaming.name.trim()} loading={act.isPending} onPress={() => act.mutate(() => api.renameSchedule(s.scheduleId, renaming.name.trim()), { onSuccess: () => setRenaming(null) })} />
              <Button title="Cancel" variant="ghost" onPress={() => setRenaming(null)} />
            </>
          ) : (
            <>
              <Heading>{`${s.scheduleName}${s.isDefault ? ' (default)' : ''}`}</Heading>
              <Muted>
                {s.slots.length} slots{s.assignments ? ` · ${s.assignments} assigned` : ''}
              </Muted>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>
                <LinkButton title="Rename" onPress={() => setRenaming({ id: s.scheduleId, name: s.scheduleName })} />
                {s.isDefault ? null : <LinkButton title="Make default" onPress={() => act.mutate(() => api.setDefaultSchedule(s.scheduleId))} />}
                {s.deleteBlockedReason ? null : (
                  <LinkButton
                    title="Delete"
                    color={palette.red}
                    onPress={() => confirm('Delete schedule?', `"${s.scheduleName}" and its ${s.slots.length} periods and breaks are removed. This cannot be undone.`, 'Delete', () => act.mutate(() => api.deleteSchedule(s.scheduleId)))}
                  />
                )}
              </View>
              {s.deleteBlockedReason ? <Muted>Cannot be deleted: {s.deleteBlockedReason}</Muted> : null}
            </>
          )}
          {s.slots.map((p) => (
            <View key={p.periodId}>
              <Muted>
                {slotName(p)} · {formatTime(p.startTime)} – {formatTime(p.endTime)}
                {p.isActive ? '' : ' · Inactive'}
                {p.activeEntryCount ? ' · In use' : ''}
              </Muted>
              <View style={{ flexDirection: 'row', gap: 16 }}>
                <LinkButton title="Edit" onPress={() => setSlot({ scheduleId: s.scheduleId, slot: p })} />
                <LinkButton title={p.isActive ? 'Deactivate' : 'Activate'} onPress={() => act.mutate(() => api.toggleSlot(s.scheduleId, p.periodId))} />
                <LinkButton title="Delete" color={palette.red} onPress={() => confirm('Delete slot?', `${slotName(p)} is removed from "${s.scheduleName}".`, 'Delete', () => act.mutate(() => api.deleteSlot(s.scheduleId, p.periodId)))} />
              </View>
            </View>
          ))}
          <LinkButton title="Add period or break" onPress={() => setSlot({ scheduleId: s.scheduleId, slot: null })} />
        </Panel>
      ))}
      <Panel style={{ gap: 12 }}>
        <Input label="New schedule" placeholder="e.g. Saturday" maxLength={60} value={name} onChangeText={setName} />
        {schedules.length ? (
          <Select label="Copy slots from" value={copyFrom} onChange={setCopyFrom} options={[{ value: 0, label: 'Start empty' }, ...schedules.map((s) => ({ value: s.scheduleId, label: s.scheduleName }))]} />
        ) : null}
        <ErrorLine error={create.error} />
        <Button title="Create schedule" disabled={!name.trim()} loading={create.isPending} onPress={() => create.mutate(undefined, { onSuccess: () => { setName(''); setCopyFrom(0); } })} />
      </Panel>
    </QueryState>
  );
}

function AssignmentEditor({ data, yearId, saved, onDirty, onSaved }: { data: api.YearSchedules; yearId: number; saved: boolean; onDirty: (d: boolean) => void; onSaved: (d: api.YearSchedules) => void }) {
  const clean = (d: api.YearSchedules) => d.rows.map((r) => ({ classId: r.classId, dayOfWeek: r.dayOfWeek, scheduleId: r.scheduleId }));
  const [rows, setRows] = useState(() => clean(data));
  const dirty = JSON.stringify(rows) !== JSON.stringify(clean(data));
  const change = (next: api.AssignmentRow[]) => {
    setRows(next);
    onDirty(JSON.stringify(next) !== JSON.stringify(clean(data)));
  };
  const patch = (i: number, p: Partial<api.AssignmentRow>) => change(rows.map((r, n) => (n === i ? { ...r, ...p } : r)));
  const save = useAdminAction(() => api.saveYearSchedules(yearId, rows));
  const twice = hasDuplicateLines(rows);
  const fallback = data.schedules.find((s) => s.isDefault)?.scheduleName ?? 'the default schedule';
  if (!data.schedules.length) return <Muted>There is no bell schedule yet. Create one first.</Muted>;
  return (
    <>
      <Muted>Every class follows {fallback} on every day unless a line says otherwise. The most specific line wins.</Muted>
      {rows.map((r, i) => (
        <Panel key={i} style={{ gap: 10 }}>
          <Select label={`Line ${i + 1}: class`} value={r.classId ?? 0} disabled={data.isClosed} onChange={(v) => patch(i, { classId: v || null })} options={[{ value: 0, label: 'Every class' }, ...data.classes.map((c) => ({ value: c.classId, label: c.className }))]} />
          <Select label={`Line ${i + 1}: day`} value={r.dayOfWeek ?? 0} disabled={data.isClosed} onChange={(v) => patch(i, { dayOfWeek: v || null })} options={[{ value: 0, label: 'Every day' }, ...DAYS.map((d, n) => ({ value: n + 1, label: d }))]} />
          <Select label={`Line ${i + 1}: follows`} value={r.scheduleId} disabled={data.isClosed} onChange={(scheduleId) => patch(i, { scheduleId })} options={data.schedules.map((s) => ({ value: s.scheduleId, label: s.scheduleName }))} />
          {data.isClosed ? null : <LinkButton title="Remove line" color={palette.red} onPress={() => change(rows.filter((_, n) => n !== i))} />}
        </Panel>
      ))}
      {twice ? <ErrorLine error="The same class and day is there twice." /> : null}
      <ErrorLine error={save.error} />
      {saved && !dirty ? <Muted>Saved.</Muted> : null}
      {data.isClosed ? null : (
        <>
          <Button title="Add a line" variant="secondary" onPress={() => change([...rows, { classId: null, dayOfWeek: null, scheduleId: (data.schedules.find((s) => !s.isDefault) ?? data.schedules[0]).scheduleId }])} />
          <Button title="Save assignments" disabled={!dirty || twice} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: (d) => { onDirty(false); onSaved(d); } })} />
        </>
      )}
    </>
  );
}

export function AdminSchedules() {
  const [tab, setTab] = useState<'schedules' | 'assign'>('schedules');
  const pick = useYearPick();
  const yearId = pick.year?.academicYearId;
  const data = useSeed(['setup-year-schedules', yearId ?? 0], () => api.getYearSchedules(yearId!), tab === 'assign' && yearId !== undefined);
  const [dirty, setDirty] = useState(false);
  const [savedYear, setSavedYear] = useState<number | null>(null);
  const { ask, onBack } = useUnsaved(dirty);
  const change = (go: () => void) =>
    ask(() => {
      setDirty(false);
      go();
    });
  return (
    <AppScreen header={<PageHeader back onBack={onBack} title="Bell schedules" />}>
      <Segmented options={[{ value: 'schedules', label: 'Schedules' }, { value: 'assign', label: 'Who follows' }]} value={tab} onChange={(t) => change(() => setTab(t))} />
      {tab === 'schedules' ? (
        <Schedules />
      ) : (
        <>
          <YearSelect pick={{ ...pick, pick: (id) => change(() => pick.pick(id)) }} />
          {yearId === undefined ? null : (
            <QueryState loading={data.isPending} error={data.error} onRetry={() => void data.refetch()}>
              {data.data ? (
                <AssignmentEditor
                  key={`${yearId}-${data.dataUpdatedAt}`}
                  data={data.data}
                  yearId={yearId}
                  saved={savedYear === yearId}
                  onDirty={setDirty}
                  onSaved={(d) => {
                    setSavedYear(yearId);
                    data.set(d);
                  }}
                />
              ) : null}
            </QueryState>
          )}
        </>
      )}
    </AppScreen>
  );
}
