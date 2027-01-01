import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminExams';
import type { Area, AreaCategory, Scale, ScaleKind, ScaleItem } from '../../../api/adminExams';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, ListItem, Toggle, useLookup } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { scaleProblem, toBands, type BandRow } from './rules';

const KINDS = [
  { value: 'PERCENT_BANDS' as const, label: 'Percentage bands (marks schemes)' },
  { value: 'RATING' as const, label: 'Rating A, B, C (skills and activities)' },
];
const row = (b: Scale['bands'][number]): BandRow => ({ code: b.gradeCode, label: b.label, min: b.minPercent == null ? '' : String(b.minPercent), fail: b.isFail });

/** A percentage scale stores only where each grade starts; it runs up to the next one. */
function ScaleForm({ scale, done }: { scale: Scale | null; done: () => void }) {
  const [name, setName] = useState(scale?.scaleName ?? '');
  const [kind, setKind] = useState<ScaleKind>(scale?.kind ?? 'PERCENT_BANDS');
  const [rows, setRows] = useState<BandRow[]>(() => (scale ? (scale.kind === 'RATING' ? scale.bands.map(row) : [...scale.bands].reverse().map(row)) : [{ code: 'A', label: '', min: '0', fail: false }]));
  const problem = scaleProblem(name, kind, rows);
  const save = useAdminAction(() => api.saveScale(scale?.gradeScaleId ?? null, { name: name.trim(), kind, bands: toBands(kind, rows) }));
  const edit = (i: number, part: Partial<BandRow>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...part } : r)));
  return (
    <>
      <Panel style={{ gap: 12 }}>
        <Input label="Scale name" maxLength={80} value={name} onChangeText={setName} />
        <Select label="Kind" value={kind} onChange={setKind} options={KINDS} disabled={!!scale} />
        <Muted>{kind === 'PERCENT_BANDS' ? 'Enter where each grade starts. The lowest grade must start at 0.' : 'The grades in the order they should appear, best first.'}</Muted>
      </Panel>
      {rows.map((r, i) => (
        <Panel key={i} style={{ gap: 8 }}>
          <Input label={`Grade ${i + 1} code`} maxLength={10} value={r.code} onChangeText={(code) => edit(i, { code })} />
          <Input label={`Grade ${i + 1} label`} maxLength={60} value={r.label} onChangeText={(label) => edit(i, { label })} />
          {kind === 'PERCENT_BANDS' ? <Input label={`Grade ${i + 1} starts at %`} keyboardType="decimal-pad" value={r.min} onChangeText={(min) => edit(i, { min })} /> : null}
          <Toggle label="Counts as fail" value={r.fail} onChange={(fail) => edit(i, { fail })} />
          <LinkButton title="Remove grade" onPress={() => setRows((all) => all.filter((_, j) => j !== i))} />
        </Panel>
      ))}
      <Button title="Add a grade" variant="secondary" icon="plus" onPress={() => setRows((all) => [...all, { code: '', label: '', min: '', fail: false }])} />
      {problem ? <Muted>{problem}</Muted> : null}
      <ErrorLine error={save.error} />
      <Button title="Save scale" disabled={!!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </>
  );
}

export function AdminScales() {
  const [form, setForm] = useState<{ scale: Scale | null } | null>(null);
  const [presets, setPresets] = useState(false);
  const close = useCallback(() => {
    setForm(null);
    setPresets(false);
  }, []);
  useCloseOnBack(!!form || presets, close);
  const list = useLookup(['scales'], api.getScales);
  const presetList = useLookup(['scale-presets'], api.getScalePresets, presets);
  const open = useAdminAction((id: number) => api.getScale(id));
  const copy = useAdminAction((code: string) => api.scaleFromPreset(code));
  const drop = useAdminAction((id: number) => api.deleteScale(id));
  const usedBy = (s: ScaleItem) => [s.schemeCount && `${s.schemeCount} scheme(s)`, s.areaCount && `${s.areaCount} activity area(s)`].filter(Boolean).join(', ') || 'Not used yet';
  return (
    <AppScreen header={<PageHeader back title="Grade scales" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {form ? (
        <ScaleForm scale={form.scale} done={close} />
      ) : presets ? (
        <>
          <ErrorLine error={copy.error} />
          <QueryState loading={presetList.isPending} error={presetList.error} onRetry={() => void presetList.refetch()}>
            {presetList.data?.map((p) => (
              <Panel key={p.code} style={{ gap: 6 }}>
                <ListItem title={p.name} lines={[p.note, p.bands.map((b) => (b.minPercent == null ? b.gradeCode : `${b.gradeCode} ${b.minPercent}%+`)).join(' · ')]} />
                <LinkButton title={`Copy ${p.name} to my school`} disabled={copy.isPending} onPress={() => copy.mutate(p.code, { onSuccess: close })} />
              </Panel>
            ))}
          </QueryState>
          <Button title="Close" variant="ghost" onPress={close} />
        </>
      ) : (
        <>
          <Button title="New scale" icon="plus" onPress={() => setForm({ scale: null })} />
          <Button title="Start from a preset" variant="secondary" onPress={() => setPresets(true)} />
          <ErrorLine error={open.error ?? drop.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length ? null : { title: 'No grade scales yet.' }}>
            {list.data?.map((s) => (
              <View key={s.gradeScaleId}>
                <ListItem title={s.scaleName} lines={[`${s.kind === 'RATING' ? 'Rating' : 'Percentage bands'} · ${s.bandCount} grades`, usedBy(s)]} onPress={() => open.mutate(s.gradeScaleId, { onSuccess: (scale) => setForm({ scale }) })} />
                <LinkButton title={`Remove ${s.scaleName}`} onPress={() => confirm('Remove this grade scale?', 'Schemes and areas that use it must be changed first.', 'Remove', () => drop.mutate(s.gradeScaleId))} />
              </View>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}

const CATEGORIES: { value: AreaCategory; label: string }[] = [
  { value: 'CO_SCHOLASTIC', label: 'Co-scholastic' },
  { value: 'DISCIPLINE', label: 'Discipline' },
  { value: 'OTHER', label: 'Other' },
];

function AreaForm({ area, scales, next, done }: { area: Area | null; scales: ScaleItem[]; next: number; done: () => void }) {
  const [name, setName] = useState(area?.name ?? '');
  const [category, setCategory] = useState<AreaCategory>(area?.category ?? 'CO_SCHOLASTIC');
  const [scaleId, setScale] = useState<number | null>(area?.ratingScaleId ?? scales[0]?.gradeScaleId ?? null);
  const [order, setOrder] = useState(String(area?.sequence ?? next));
  const save = useAdminAction(() => api.saveArea(area?.areaId ?? null, { name: name.trim(), category, ratingScaleId: scaleId!, sequence: Number(order) || 0 }));
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Area name" maxLength={60} value={name} onChangeText={setName} />
      <Select label="Category" value={category} onChange={setCategory} options={CATEGORIES} />
      <Select label="Graded on" value={scaleId} onChange={setScale} options={scales.map((s) => ({ value: s.gradeScaleId, label: s.scaleName }))} emptyText="Add a rating scale first." />
      <Input label="Order" keyboardType="number-pad" maxLength={4} value={order} onChangeText={setOrder} />
      <ErrorLine error={save.error} />
      <Button title="Save area" disabled={!name.trim() || scaleId === null} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminActivityAreas() {
  const [form, setForm] = useState<{ area: Area | null } | null>(null);
  useCloseOnBack(!!form, useCallback(() => setForm(null), []));
  const list = useLookup(['areas'], api.getAreas);
  const scales = useLookup(['scales'], api.getScales);
  const ratings = (scales.data ?? []).filter((s) => s.kind === 'RATING');
  const starter = useAdminAction(() => api.addStarterAreas());
  const drop = useAdminAction((id: number) => api.deleteArea(id));
  return (
    <AppScreen header={<PageHeader back title="Activity areas" subtitle="Graded on the report card" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {form ? (
        <AreaForm area={form.area} scales={ratings} next={(list.data?.length ?? 0) + 1} done={() => setForm(null)} />
      ) : (
        <>
          <Button title="New area" icon="plus" disabled={!scales.data} onPress={() => setForm({ area: null })} />
          <Button title="Add the usual areas" variant="secondary" loading={starter.isPending} onPress={() => starter.mutate(undefined)} />
          <ErrorLine error={starter.error ?? drop.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length ? null : { title: 'No activity areas yet.' }}>
            {CATEGORIES.map((c) => {
              const rows = (list.data ?? []).filter((a) => a.category === c.value);
              return rows.length ? (
                <View key={c.value} style={{ gap: 8 }}>
                  <Heading>{c.label}</Heading>
                  {rows.map((a) => (
                    <View key={a.areaId}>
                      <ListItem title={a.name} lines={[`${a.ratingScaleName} · order ${a.sequence}`]} onPress={() => setForm({ area: a })} />
                      <LinkButton title={`Remove ${a.name}`} onPress={() => confirm('Remove this area?', 'Grades already given stay on published cards.', 'Remove', () => drop.mutate(a.areaId))} />
                    </View>
                  ))}
                </View>
              ) : null;
            })}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
