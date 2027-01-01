import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminAcademics';
import type { Period } from '../../../api/adminAcademics';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Text } from '../../../components/Text';
import { formatTime } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, TimeField, useAdminAction } from '../daily/parts';
import { useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { periodProblem } from './rules';

const nameOf = (p: Period) => (p.slotType === 'BREAK' ? `${p.label ?? 'Break'} (break)` : `Period ${p.periodNumber}`);

function PeriodForm({ period: p, done }: { period: Period | null; done: () => void }) {
  const [type, setType] = useState<'PERIOD' | 'BREAK'>(p?.slotType ?? 'PERIOD');
  const [number, setNumber] = useState(p?.periodNumber?.toString() ?? '');
  const [label, setLabel] = useState(p?.label ?? '');
  const [start, setStart] = useState(p?.startTime.slice(0, 5) ?? '');
  const [end, setEnd] = useState(p?.endTime.slice(0, 5) ?? '');
  const isBreak = type === 'BREAK';
  const problem = periodProblem(isBreak, number, label, start, end);
  const save = useAdminAction(() => api.savePeriod(p?.periodId ?? null, { slotType: type, ...(isBreak ? { label: label.trim() } : { periodNumber: Number(number) }), startTime: start, endTime: end }));
  return (
    <Panel style={{ gap: 12 }}>
      {p ? null : (
        <Segmented
          options={[
            { value: 'PERIOD', label: 'Period' },
            { value: 'BREAK', label: 'Break' },
          ]}
          value={type}
          onChange={setType}
        />
      )}
      {isBreak ? <Input label="Break name" maxLength={50} value={label} onChangeText={setLabel} /> : <Input label="Period number" keyboardType="number-pad" maxLength={2} value={number} onChangeText={setNumber} />}
      <TimeField label="Start time" value={start} onChange={setStart} />
      <TimeField label="End time" value={end} onChange={setEnd} />
      <ErrorLine error={save.error} />
      {problem ? <Muted>{problem}</Muted> : null}
      <Button title={p ? 'Update' : 'Create'} disabled={!!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminPeriods() {
  const list = useLookup(['periods'], api.getPeriods);
  const [form, setForm] = useState<Period | 'new' | null>(null);
  const close = useCallback(() => setForm(null), []);
  useCloseOnBack(form !== null, close);
  const toggle = useAdminAction(api.togglePeriod);
  return (
    <AppScreen header={<PageHeader back title="Periods" subtitle="The bell schedule" />} onRefresh={form ? undefined : () => void list.refetch()}>
      {form ? (
        <PeriodForm period={form === 'new' ? null : form} done={close} />
      ) : (
        <>
          <Button title="Add period or break" icon="plus" onPress={() => setForm('new')} />
          <ErrorLine error={toggle.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No periods yet', icon: 'clock' } : null}>
            {(list.data ?? []).map((p) => (
              <Panel key={p.periodId} style={{ gap: 4 }}>
                <Text variant="body" weight="bold" color={palette.ink}>
                  {nameOf(p)}
                </Text>
                <Muted>
                  {formatTime(p.startTime)} to {formatTime(p.endTime)} · {p.statusName}
                  {p.activeEntryCount ? ` · in ${p.activeEntryCount} slot(s)` : ''}
                </Muted>
                <View style={{ flexDirection: 'row', gap: 20 }}>
                  <LinkButton title="Edit" onPress={() => setForm(p)} />
                  <LinkButton
                    title={p.statusName === 'Active' ? 'Deactivate' : 'Activate'}
                    disabled={toggle.isPending}
                    onPress={() => confirm(`${p.statusName === 'Active' ? 'Deactivate' : 'Activate'} this?`, nameOf(p), 'Yes', () => toggle.mutate(p.periodId))}
                  />
                </View>
              </Panel>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
