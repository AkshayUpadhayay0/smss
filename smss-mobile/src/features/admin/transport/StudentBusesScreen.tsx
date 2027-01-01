import { useState } from 'react';
import * as api from '../../../api/adminTransport';
import { Button } from '../../../components/Button';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Toggle, useLookup } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';

/** The server saves at most this many students at a time. */
const MAX_PER_SAVE = 500;

export function AdminStudentBuses() {
  const data = useLookup(['student-buses'], api.getStudentBuses);
  const [area, setArea] = useState(0);
  const [show, setShow] = useState<'all' | 'none'>('all');
  const [bus, setBus] = useState<number | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const save = useAdminAction(() => api.setStudentBus([...picked], bus!));
  const d = data.data;
  const areas = [...new Map((d?.students ?? []).map((s) => [s.areaId, s.areaName]))];
  const rows = (d?.students ?? []).filter((s) => (!area || s.areaId === area) && (show === 'all' || s.vehicleId === null));
  const editable = !!d && !d.isClosedYear;
  const names = (ids: number[]) => (d?.vehicles ?? []).filter((v) => ids.includes(v.vehicleId)).map((v) => v.vehicleLabel).join(', ');
  // a new filter starts a new selection: a hidden student is never changed by surprise
  const filter = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPicked(new Set());
  };

  return (
    <AppScreen header={<PageHeader back title="Student Buses" subtitle={d?.academicYearName ?? null} />} onRefresh={() => void data.refetch()}>
      <QueryState loading={data.isPending} error={d ? null : data.error} onRetry={() => void data.refetch()}>
        {d?.withoutBus ? <ErrorLine error={`${d.withoutBus} student(s) have no bus yet.`} /> : null}
        <Select label="Area" value={area} onChange={filter(setArea)} options={[{ value: 0, label: 'All areas' }, ...areas.map(([value, label]) => ({ value, label }))]} />
        <Select
          label="Show"
          value={show}
          onChange={filter(setShow)}
          options={[
            { value: 'all', label: 'All students' },
            { value: 'none', label: 'Without a bus' },
          ]}
        />
        {editable ? (
          <Panel style={{ gap: 10 }}>
            <Select label="Bus for the ticked students" value={bus} onChange={setBus} options={(d?.vehicles ?? []).map((v) => ({ value: v.vehicleId, label: `${v.vehicleLabel} (${v.registrationNumber})` }))} />
            <LinkButton title={`Tick all shown (${rows.length})`} onPress={() => setPicked(new Set(rows.map((s) => s.studentId)))} />
            <ErrorLine error={save.error} />
            {save.data ? <Muted>Bus set for {save.data.changed} student(s).</Muted> : null}
            <Button
              title={`Set bus (${picked.size})`}
              disabled={bus === null || !picked.size || picked.size > MAX_PER_SAVE}
              loading={save.isPending}
              onPress={() => confirm('Set the bus?', `${picked.size} student(s). A change of bus counts from today.`, 'Set', () => save.mutate(undefined, { onSuccess: () => setPicked(new Set()) }))}
            />
          </Panel>
        ) : null}
        {rows.length === 0 ? <Muted>No students to show.</Muted> : null}
        {rows.map((s) => (
          <Panel key={s.studentId} style={{ gap: 4 }}>
            {editable ? (
              <Toggle
                label={s.studentName}
                value={picked.has(s.studentId)}
                onChange={(on) => {
                  const next = new Set(picked);
                  if (on) next.add(s.studentId);
                  else next.delete(s.studentId);
                  setPicked(next);
                }}
              />
            ) : (
              <Muted>{s.studentName}</Muted>
            )}
            <Muted>
              {s.areaName} · {s.vehicleLabel ?? `No bus${names(s.areaVehicleIds) ? ` · serves this area: ${names(s.areaVehicleIds)}` : ''}`}
            </Muted>
          </Panel>
        ))}
      </QueryState>
    </AppScreen>
  );
}
