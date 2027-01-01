import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminFeeSetup';
import { getClasses, type Year } from '../../../api/adminSetup';
import { ApiError } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Line } from '../money/parts';
import { Heading, ListItem, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { useUnsaved, useYearPick, YearSelect } from '../setup/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { defaultStart, isRecurring, lineError, removalMessage, toLineRequest, totalsByFrequency, type LineForm } from './rules';

interface Range { start: string; end: string }

/** Bills the months before a fee starts, for the students already on the structure. */
function Backdate({ structureId, line, year, done, applied }: { structureId: number; line: api.StructureLine; year: Range; done: () => void; applied: () => void }) {
  const current = line.effectiveFrom.slice(0, 10);
  const [from, setFrom] = useState(year.start);
  const [reason, setReason] = useState('');
  const [sure, setSure] = useState(false);
  const preview = useAdminAction((date: string) => api.previewBackdating(structureId, line.feeTypeId, date));
  const apply = useAdminAction(() => api.applyBackdating(structureId, line.feeTypeId, { fromDate: preview.data!.fromDate, reason: reason.trim(), expectedDuesCount: preview.data!.duesCount }));
  const wrong = from >= current ? `Choose a date before ${formatFull(current)}, where this fee starts` : from < year.start ? 'The date cannot be before the academic year starts' : null;
  const p = preview.data;
  useCloseOnBack(true, done);
  return (
    <Panel style={{ gap: 12 }}>
      <Heading>{`Apply ${line.feeTypeName} to earlier months`}</Heading>
      <Muted>This fee starts on {formatFull(current)}. Dues are created from the date you choose up to today, and the start moves back. Nothing is created until you confirm.</Muted>
      <DateField
        label="Apply from"
        value={from}
        initial={year.start}
        min={year.start}
        error={wrong}
        onChange={(d) => {
          setFrom(d);
          setSure(false);
          preview.reset();
        }}
      />
      <Button title="Show what will be created" variant="secondary" disabled={!!wrong} loading={preview.isPending} onPress={() => preview.mutate(from)} />
      <ErrorLine error={preview.error} />
      {p && p.duesCount === 0 ? <Muted>Nothing to create in that period (or it was already applied).</Muted> : null}
      {p && p.duesCount > 0 ? (
        <>
          <Text variant="body">
            {p.duesCount} due(s) worth {inr(p.totalAmount)} for {p.studentsCount} student(s), dated {formatFull(p.fromDate)} to {formatFull(p.toDate)}.
          </Text>
          {p.students.map((s) => (
            <Line key={s.studentId} label={`${s.studentName} (${s.duesCount})`} value={inr(s.amount)} />
          ))}
          <Input label="Reason" multiline maxLength={500} value={reason} onChangeText={setReason} />
          <Toggle label="I have checked the list and want these dues created" value={sure} onChange={setSure} />
          <ErrorLine error={apply.error} />
          <Button title="Create earlier dues" disabled={!sure || !reason.trim()} loading={apply.isPending} onPress={() => apply.mutate(undefined, { onSuccess: applied })} />
        </>
      ) : null}
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

interface Setup { frequencies: api.Frequency[]; feeTypes: api.FeeTypeOption[]; classes: { classId: number; className: string; statusName?: string | null }[]; structure: api.Structure | null }

function Builder({ setup, year, today, done, reload, onDirty }: { setup: Setup; year: Year; today: string; done: () => void; reload: () => void; onDirty: (d: boolean) => void }) {
  const { frequencies, feeTypes, classes, structure } = setup;
  const range = { start: year.startDate.slice(0, 10), end: year.endDate.slice(0, 10) };
  const blank = (key: number): LineForm => ({ key, feeTypeId: null, frequencyId: null, amount: '', dueDay: '', effectiveFrom: defaultStart(range, today, !!structure?.hasAssignedStudents) });
  const [initial] = useState<LineForm[]>(() =>
    structure
      ? structure.details.map((d, i) => ({ key: i, feeTypeId: d.feeTypeId, frequencyId: d.frequencyId, amount: String(d.amount), dueDay: d.dueDay == null ? '' : String(d.dueDay), effectiveFrom: d.effectiveFrom.slice(0, 10) }))
      : [blank(0)],
  );
  const [classId, setClassId] = useState<number | null>(structure?.classId ?? null);
  const [name, setName] = useState(structure?.structureName ?? '');
  const [named, setNamed] = useState(!!structure);
  const [lines, setLines] = useState(initial);
  const [backdate, setBackdate] = useState<api.StructureLine | null>(null);
  const [dirty, setDirty] = useState(false);
  const touch = () => {
    setDirty(true);
    onDirty(true);
  };
  const change = (next: LineForm[]) => {
    setLines(next);
    touch();
  };
  const patch = (key: number, p: Partial<LineForm>) => change(lines.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const body = () => ({ structureName: name.trim(), details: lines.map((l) => toLineRequest(l, frequencies)) });
  const save = useAdminAction((confirmed: { confirmDueRemoval?: boolean; confirmLineRemoval?: boolean }) =>
    structure ? api.updateStructure(structure.feeStructureId, { ...body(), ...confirmed }) : api.createStructure({ academicYearId: year.academicYearId, classId: classId!, ...body() }),
  );
  // the server asks before it removes unpaid dues
  const send = (confirmed: { confirmDueRemoval?: boolean; confirmLineRemoval?: boolean }) =>
    save.mutate(confirmed, {
      onSuccess: () => {
        onDirty(false);
        done();
      },
      onError: (e) => {
        const c = e instanceof ApiError && e.status === 409 ? (e.data as api.Removal | null) : null;
        if (!c?.confirmationRequired) return;
        const removal = c.kind === 'LINE_REMOVAL';
        confirm(removal ? 'Remove this fee from the structure?' : 'Move the start date later?', removalMessage(c), removal ? 'Remove fee and delete dues' : 'Remove and save', () =>
          send({ ...confirmed, ...(removal ? { confirmLineRemoval: true } : { confirmDueRemoval: true }) }),
        );
      },
    });
  const problem =
    classId === null ? 'Choose the class.' : !name.trim() ? 'Enter a structure name.' : (lines.map((l, i) => ({ i, e: lineError(l, frequencies, range) })).filter((x) => x.e).map((x) => `Fee head ${x.i + 1}: ${x.e}`)[0] ?? null);
  const asked = save.error instanceof ApiError && !!(save.error.data as api.Removal | null)?.confirmationRequired;
  if (backdate && structure) return <Backdate structureId={structure.feeStructureId} line={backdate} year={range} done={() => setBackdate(null)} applied={reload} />;
  const locked = year.isClosed;
  return (
    <>
      <Panel style={{ gap: 12 }}>
        <Muted>{year.yearName}</Muted>
        <Select
          label="Class"
          value={classId}
          disabled={!!structure}
          options={classes.filter((c) => c.statusName === 'Active' || c.classId === structure?.classId).map((c) => ({ value: c.classId, label: c.className }))}
          onChange={(id) => {
            setClassId(id);
            if (!named) setName(`${classes.find((c) => c.classId === id)?.className} Fees ${year.yearName}`);
            touch();
          }}
        />
        <Input
          label="Structure name"
          maxLength={150}
          value={name}
          onChangeText={(v) => {
            setName(v);
            setNamed(true);
            touch();
          }}
        />
        {structure ? <Muted>The year and class of a structure cannot be changed.</Muted> : null}
      </Panel>
      <Heading>Fee heads</Heading>
      {feeTypes.some((t) => t.isActive) ? null : <ErrorLine error="You have no active fee types yet. Add them under Fee types first." />}
      {lines.map((l, i) => {
        const saved = structure?.details.find((d) => d.feeTypeId === initial.find((x) => x.key === l.key)?.feeTypeId);
        const taken = lines.filter((x) => x.key !== l.key).map((x) => x.feeTypeId);
        const recurring = isRecurring(frequencies, l.frequencyId);
        return (
          <Panel key={l.key} style={{ gap: 12 }}>
            <Select
              label={`Fee head ${i + 1}: fee type`}
              value={l.feeTypeId}
              options={feeTypes.filter((t) => (t.isActive || t.feeTypeId === l.feeTypeId) && !taken.includes(t.feeTypeId)).map((t) => ({ value: t.feeTypeId, label: t.feeTypeName }))}
              onChange={(feeTypeId) => patch(l.key, { feeTypeId })}
            />
            <Select
              label={`Fee head ${i + 1}: frequency`}
              value={l.frequencyId}
              disabled={!!saved?.hasDues}
              options={frequencies.map((f) => ({ value: f.frequencyId, label: f.frequencyName }))}
              onChange={(frequencyId) => patch(l.key, { frequencyId })}
            />
            {saved?.hasDues ? <Muted>Students have dues for this fee, so its frequency cannot change.</Muted> : null}
            {recurring ? <Input label={`Fee head ${i + 1}: due day of the month`} keyboardType="number-pad" maxLength={2} value={l.dueDay} onChangeText={(dueDay) => patch(l.key, { dueDay })} /> : null}
            <Input label={`Fee head ${i + 1}: amount (₹)`} keyboardType="numeric" value={l.amount} onChangeText={(amount) => patch(l.key, { amount })} />
            <DateField label={`Fee head ${i + 1}: effective from`} value={l.effectiveFrom || null} initial={range.start} min={range.start} max={range.end} onChange={(effectiveFrom) => patch(l.key, { effectiveFrom })} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>
              {saved && !locked ? <LinkButton title="Apply to earlier months" disabled={dirty} onPress={() => setBackdate(saved)} /> : null}
              {lines.length > 1 ? <LinkButton title="Remove fee head" color={palette.red} onPress={() => change(lines.filter((x) => x.key !== l.key))} /> : null}
            </View>
            {saved && !locked && dirty ? <Muted>Save your changes before billing earlier months.</Muted> : null}
          </Panel>
        );
      })}
      <Button title="Add fee head" variant="secondary" onPress={() => change([...lines, blank(Math.max(...lines.map((l) => l.key)) + 1)])} />
      <Panel style={{ gap: 4 }}>
        {totalsByFrequency(lines, frequencies).map((t) => (
          <Line key={t.name} label={t.name} value={inr(t.total)} strong />
        ))}
      </Panel>
      {locked ? <Muted>This year is closed, so the structure cannot be changed.</Muted> : null}
      {dirty && problem ? <ErrorLine error={problem} /> : null}
      {asked ? null : <ErrorLine error={save.error} />}
      <Button title={structure ? 'Update fee structure' : 'Save fee structure'} disabled={locked || !!problem || (!!structure && !dirty)} loading={save.isPending} onPress={() => send({})} />
    </>
  );
}

function Editor({ id, year, done, onDirty }: { id: number | null; year: Year; done: () => void; onDirty: (d: boolean) => void }) {
  const dashboard = useSchoolAdminDashboard();
  const [version, setVersion] = useState(0);
  const load = useLookup(['setup-structure', id ?? 0, version], async (): Promise<Setup> => {
    const [frequencies, feeTypes, classes, structure] = await Promise.all([api.getFrequencies(), api.getFeeTypes(), getClasses(), id === null ? null : api.getStructure(id)]);
    return { frequencies, feeTypes, classes, structure };
  });
  return (
    <QueryState loading={load.isPending || dashboard.isPending} error={load.error ?? dashboard.error} onRetry={() => void load.refetch()}>
      {load.data && dashboard.data ? (
        <Builder
          key={version}
          setup={load.data}
          year={year}
          today={dashboard.data.today}
          done={done}
          onDirty={onDirty}
          reload={() => setVersion((v) => v + 1)}
        />
      ) : null}
    </QueryState>
  );
}

export function AdminFeeStructures() {
  const pick = useYearPick();
  const year = pick.year;
  const list = useLookup(['setup-structures', year?.academicYearId], () => api.getStructures(year!.academicYearId), !!year);
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [dirty, setDirty] = useState(false);
  const toggle = useAdminAction(api.toggleStructure);
  const finish = useCallback(() => {
    setDirty(false);
    setEditing(null);
  }, []);
  const { onBack } = useUnsaved(dirty, finish);
  useCloseOnBack(editing !== null && !dirty, finish);
  return (
    <AppScreen header={<PageHeader back onBack={editing === null ? undefined : onBack} title={editing === null ? 'Fee structures' : editing === 'new' ? 'Add fee structure' : 'Edit fee structure'} />}>
      {editing !== null && year ? (
        <Editor id={editing === 'new' ? null : editing} year={year} done={finish} onDirty={setDirty} />
      ) : (
        <>
          <YearSelect pick={pick} />
          <Button title="Add fee structure" icon="plus" disabled={!year || year.isClosed} onPress={() => setEditing('new')} />
          <ErrorLine error={toggle.error} />
          {year ? (
            <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
              {list.data?.length ? null : <Muted>No fee structures in this year yet.</Muted>}
              {[...(list.data ?? [])]
                .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }))
                .map((s) => (
                  <View key={s.feeStructureId}>
                    <ListItem title={s.structureName} lines={[`${s.className} · ${s.lineCount} fee head(s)`]} right={s.isActive ? null : 'Inactive'} onPress={() => setEditing(s.feeStructureId)} />
                    {year.isClosed ? null : (
                      <LinkButton
                        title={s.isActive ? 'Deactivate' : 'Activate'}
                        color={s.isActive ? palette.red : undefined}
                        onPress={() => confirm(`${s.isActive ? 'Deactivate' : 'Activate'} fee structure?`, `"${s.structureName}" will be marked ${s.isActive ? 'Inactive. Nothing is deleted.' : 'Active again.'}`, s.isActive ? 'Deactivate' : 'Activate', () => toggle.mutate(s.feeStructureId))}
                      />
                    )}
                  </View>
                ))}
            </QueryState>
          ) : null}
        </>
      )}
    </AppScreen>
  );
}
