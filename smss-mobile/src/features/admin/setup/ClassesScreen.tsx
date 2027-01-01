import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { ListItem, useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { useYearPick, YearSelect } from './parts';
import { validOrder } from './rules';

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

function ClassForm({ item, all, yearId, done }: { item: api.SchoolClass | null; all: api.SchoolClass[]; yearId: number | null; done: () => void }) {
  const [name, setName] = useState(item?.className ?? '');
  const [code, setCode] = useState(item?.classCode ?? '');
  const [order, setOrder] = useState(item ? String(item.sequenceOrder) : '');
  const [next, setNext] = useState<number>(item?.nextClassId ?? 0);
  const save = useAdminAction(() => {
    const body = { className: name.trim(), classCode: code.trim() || null, sequenceOrder: Number(order), nextClassId: next || null };
    return api.saveClass(item?.classId ?? null, item ? body : { ...body, academicYearId: yearId! });
  });
  useCloseOnBack(true, done);
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Class name" maxLength={50} value={name} onChangeText={setName} />
      <Input label="Class code (optional)" maxLength={20} value={code} onChangeText={setCode} />
      <Input label="Sequence order" hint="Lower numbers appear first" keyboardType="number-pad" value={order} onChangeText={setOrder} />
      <Select
        label="Next class"
        value={next}
        onChange={setNext}
        options={[
          { value: 0, label: 'None: the last class (students pass out)' },
          ...all.filter((c) => c.classId !== item?.classId).map((c) => ({ value: c.classId, label: c.statusName === 'Active' ? c.className : `${c.className} (inactive)` })),
        ]}
      />
      <ErrorLine error={save.error} />
      <Button title={item ? 'Save' : 'Add class'} disabled={!name.trim() || !validOrder(order)} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function SectionForm({ item, classes, yearId, done }: { item: api.SchoolSection | null; classes: api.SchoolClass[]; yearId: number | null; done: () => void }) {
  const [classId, setClassId] = useState<number | null>(item?.classId ?? null);
  const [name, setName] = useState(item?.sectionName ?? '');
  const [max, setMax] = useState(item?.maxStrength == null ? '' : String(item.maxStrength));
  const save = useAdminAction(() => {
    const body = { classId: classId!, sectionName: name.trim(), maxStrength: max.trim() ? Number(max) : null };
    return api.saveSection(item?.sectionId ?? null, item ? body : { ...body, academicYearId: yearId! });
  });
  const maxOk = !max.trim() || validOrder(max);
  useCloseOnBack(true, done);
  return (
    <Panel style={{ gap: 12 }}>
      <Select
        label="Class"
        value={classId}
        onChange={setClassId}
        options={classes.filter((c) => c.statusName === 'Active' || c.classId === item?.classId).map((c) => ({ value: c.classId, label: c.className }))}
        emptyText="No class is offered in this year."
      />
      <Input label="Section name" maxLength={20} value={name} onChangeText={setName} />
      <Input label="Max strength (optional)" keyboardType="number-pad" value={max} onChangeText={setMax} error={maxOk ? null : 'Enter a whole number from 1 to 32767'} />
      <ErrorLine error={save.error} />
      <Button title={item ? 'Save' : 'Add section'} disabled={classId === null || !name.trim() || !maxOk} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminClasses() {
  const pick = useYearPick();
  const yearId = pick.year?.academicYearId ?? null;
  const [tab, setTab] = useState<'classes' | 'sections'>('classes');
  const [editClass, setEditClass] = useState<api.SchoolClass | 'new' | null>(null);
  const [editSection, setEditSection] = useState<api.SchoolSection | 'new' | null>(null);
  const classes = useLookup(['setup-classes'], () => api.getClasses());
  const sections = useLookup(['setup-sections'], () => api.getSections());
  const offeredClasses = useLookup(['setup-classes', yearId], () => api.getClasses(yearId!), yearId !== null);
  const offeredSections = useLookup(['setup-sections', yearId], () => api.getSections(yearId!), yearId !== null);
  const toggleC = useAdminAction(api.toggleClass);
  const toggleS = useAdminAction(api.toggleSection);
  const canAdd = yearId !== null && !pick.year?.isClosed;
  const sortedClasses = [...(classes.data ?? [])].sort((a, b) => a.sequenceOrder - b.sequenceOrder || byName(a.className, b.className));
  const sortedSections = [...(sections.data ?? [])].sort((a, b) => a.classSequenceOrder - b.classSequenceOrder || byName(a.className, b.className) || byName(a.sectionName, b.sectionName));
  const inYear = (ids: number[] | undefined, id: number) => (ids && !ids.includes(id) ? 'Not in this year' : null);
  const toggle = (label: string, what: string, active: boolean, run: () => void) =>
    confirm(`${active ? 'Deactivate' : 'Activate'} ${what}?`, `"${label}" will be marked ${active ? 'Inactive. Nothing is deleted.' : 'Active again.'}`, active ? 'Deactivate' : 'Activate', run);
  const list = tab === 'classes' ? classes : sections;
  return (
    <AppScreen header={<PageHeader back title="Classes and sections" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {editClass ? (
        <ClassForm item={editClass === 'new' ? null : editClass} all={sortedClasses} yearId={yearId} done={() => setEditClass(null)} />
      ) : editSection ? (
        <SectionForm item={editSection === 'new' ? null : editSection} classes={editSection === 'new' ? (offeredClasses.data ?? []) : sortedClasses} yearId={yearId} done={() => setEditSection(null)} />
      ) : (
        <>
          <YearSelect pick={pick} />
          <Segmented options={[{ value: 'classes', label: 'Classes' }, { value: 'sections', label: 'Sections' }]} value={tab} onChange={setTab} />
          <Button title={tab === 'classes' ? 'Add class' : 'Add section'} icon="plus" disabled={!canAdd} onPress={() => (tab === 'classes' ? setEditClass('new') : setEditSection('new'))} />
          <Muted>A new one is offered in the year above.</Muted>
          <ErrorLine error={toggleC.error ?? toggleS.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
            {list.data?.length ? null : <Muted>None yet. Add one, or use Import masters.</Muted>}
            {tab === 'classes'
              ? sortedClasses.map((c) => {
                  const active = c.statusName === 'Active';
                  return (
                    <View key={c.classId}>
                      <ListItem
                        title={c.className}
                        lines={[`Order ${c.sequenceOrder}${c.classCode ? ` · ${c.classCode}` : ''}`, `Next: ${c.nextClassName ?? 'students pass out'}`, inYear(offeredClasses.data?.map((x) => x.classId), c.classId)]}
                        right={active ? null : 'Inactive'}
                        onPress={() => setEditClass(c)}
                      />
                      <LinkButton title={active ? 'Deactivate' : 'Activate'} color={active ? palette.red : undefined} onPress={() => toggle(c.className, 'class', active, () => toggleC.mutate(c.classId))} />
                    </View>
                  );
                })
              : sortedSections.map((s) => {
                  const active = s.statusName === 'Active';
                  const label = `${s.className} – ${s.sectionName}`;
                  return (
                    <View key={s.sectionId}>
                      <ListItem
                        title={label}
                        lines={[s.maxStrength == null ? 'No limit' : `Max ${s.maxStrength}`, inYear(offeredSections.data?.map((x) => x.sectionId), s.sectionId)]}
                        right={active ? null : 'Inactive'}
                        onPress={() => setEditSection(s)}
                      />
                      <LinkButton title={active ? 'Deactivate' : 'Activate'} color={active ? palette.red : undefined} onPress={() => toggle(label, 'section', active, () => toggleS.mutate(s.sectionId))} />
                    </View>
                  );
                })}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
