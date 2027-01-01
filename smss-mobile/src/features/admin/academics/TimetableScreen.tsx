import { useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminAcademics';
import type { ApplyResult, TimetableEntry, TimetableVersion } from '../../../api/adminAcademics';
import { getAcademicYears, getSections } from '../../../api/adminDaily';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatTime } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, Toggle, useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';

const STATE = { ACTIVE: 'Active', DRAFT: 'Draft', ARCHIVED: 'Archived' };

interface Slot { dayOfWeek: number; dayName: string; periodId: number; periodNumber: number; entry: TimetableEntry | null }

function SlotForm({ slot, timetableId, sectionId, yearId, done }: { slot: Slot; timetableId: number; sectionId: number; yearId: number; done: () => void }) {
  const lookups = useLookup(['section-lookups', sectionId, yearId], () => api.getSectionLookups(sectionId, yearId));
  const [subject, setSubject] = useState<number | null>(slot.entry?.subjectId ?? null);
  const [teacher, setTeacher] = useState(slot.entry?.employeeId ?? '');
  const [room, setRoom] = useState(slot.entry?.roomNo ?? '');
  const save = useAdminAction(() => api.assignSlot(timetableId, { dayOfWeek: slot.dayOfWeek, periodId: slot.periodId, subjectId: subject!, employeeId: teacher || null, roomNo: room.trim() || null }));
  const clear = useAdminAction(() => api.clearSlot(timetableId, slot.dayOfWeek, slot.periodId));
  return (
    <Panel style={{ gap: 12 }}>
      <Heading>{`${slot.dayName}, period ${slot.periodNumber}`}</Heading>
      <Select label="Subject" value={subject} onChange={setSubject} emptyText="This class has no subjects yet." options={(lookups.data?.subjects ?? []).map((s) => ({ value: s.subjectId, label: s.subjectName }))} />
      <Select label="Teacher" value={teacher} onChange={setTeacher} options={[{ value: '', label: 'No teacher yet' }, ...(lookups.data?.teachers ?? []).map((t) => ({ value: t.employeeId, label: t.fullName }))]} />
      <Input label="Room (optional)" maxLength={20} value={room} onChangeText={setRoom} />
      <ErrorLine error={save.error ?? clear.error ?? lookups.error} />
      <Button title="Save" disabled={subject === null} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      {slot.entry ? <Button title="Clear slot" variant="danger" loading={clear.isPending} onPress={() => clear.mutate(undefined, { onSuccess: done })} /> : null}
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

/** A new or copied draft, or a new name. */
function NameForm({ version, rename, sectionId, yearId, versions, done }: { version: TimetableVersion | null; rename: boolean; sectionId: number; yearId: number; versions: TimetableVersion[]; done: (created?: number) => void }) {
  const [name, setName] = useState(rename ? version!.timetableName : version ? `${version.timetableName} copy` : versions.length ? '' : 'Regular timetable');
  const [from, setFrom] = useState(!rename && version ? version.timetableId : 0);
  const save = useAdminAction(async () => {
    if (rename) {
      await api.renameVersion(version!.timetableId, name.trim());
      return undefined;
    }
    return (await api.createVersion(sectionId, yearId, name.trim(), from || null)).timetableId;
  });
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Name" maxLength={80} value={name} onChangeText={setName} />
      {rename ? null : (
        <>
          <Select label="Start from" value={from} onChange={setFrom} options={[{ value: 0, label: 'A blank timetable' }, ...versions.map((v) => ({ value: v.timetableId, label: `A copy of ${v.timetableName}` }))]} />
          <Muted>A new timetable is a draft: nobody sees it until you activate it.</Muted>
        </>
      )}
      <ErrorLine error={save.error} />
      <Button title={rename ? 'Rename' : 'Create draft'} disabled={!name.trim()} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={() => done()} />
    </Panel>
  );
}

/** Copy to other sections of the class: previewed first, each gets its own new draft. */
function ApplyForm({ version, siblings, done }: { version: TimetableVersion; siblings: { sectionId: number; sectionName: string }[]; done: () => void }) {
  const [picks, setPicks] = useState<number[]>([]);
  const [name, setName] = useState(version.timetableName);
  const [preview, setPreview] = useState<ApplyResult | null>(null);
  const check = useAdminAction(() => api.previewApply(version.timetableId, picks, name.trim() || null));
  const apply = useAdminAction(() => api.applyVersion(version.timetableId, picks, name.trim() || null));
  const creates = preview?.sections.filter((s) => s.created).length ?? 0;
  return (
    <Panel style={{ gap: 10 }}>
      <Muted>Creates a new draft for each chosen section. A teacher is copied only where free. Nothing is overwritten.</Muted>
      {siblings.length === 0 ? <Muted>This class has no other section.</Muted> : null}
      {siblings.map((s) => (
        <Toggle
          key={s.sectionId}
          label={`Section ${s.sectionName}`}
          value={picks.includes(s.sectionId)}
          onChange={(on) => {
            setPicks(on ? [...picks, s.sectionId] : picks.filter((x) => x !== s.sectionId));
            setPreview(null);
          }}
        />
      ))}
      <Input
        label="Name of the new timetables"
        maxLength={80}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setPreview(null);
        }}
      />
      {(preview?.sections ?? []).map((s) => (
        <Muted key={s.sectionId}>
          Section {s.sectionName}: {s.skipReason ? `skipped, ${s.skipReason}` : `${s.slotsCopied} copied, ${s.slotsNeedingTeacher} without a teacher, ${s.slotsSkipped} left out`}
        </Muted>
      ))}
      <ErrorLine error={check.error ?? apply.error} />
      <Button title="Preview" variant="secondary" disabled={!picks.length} loading={check.isPending} onPress={() => check.mutate(undefined, { onSuccess: setPreview })} />
      <Button title={`Create ${creates} draft(s)`} disabled={!preview || creates === 0} loading={apply.isPending} onPress={() => apply.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function VersionActions({ version: v, onForm }: { version: TimetableVersion; onForm: (kind: 'rename' | 'copy' | 'apply') => void }) {
  const check = useAdminAction(() => api.checkVersion(v.timetableId));
  const activate = useAdminAction(() => api.activateVersion(v.timetableId));
  const archive = useAdminAction(() => api.archiveVersion(v.timetableId));
  const restore = useAdminAction(() => api.restoreVersion(v.timetableId));
  const drop = useAdminAction(() => api.deleteVersion(v.timetableId));
  const c = check.data;
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
        <LinkButton title="Check" onPress={() => check.mutate(undefined)} />
        {!v.isActive ? (
          <LinkButton
            title="Activate"
            onPress={() =>
              confirm(`Activate ${v.timetableName}?`, `It becomes the timetable everyone sees.${v.needsTeacherCount ? ` ${v.needsTeacherCount} slot(s) have no teacher.` : ''}`, 'Activate', () =>
                // if it cannot be activated, show every problem, not only the first
                activate.mutate(undefined, { onError: () => check.mutate(undefined) }),
              )
            }
          />
        ) : null}
        <LinkButton title="Copy" onPress={() => onForm('copy')} />
        <LinkButton title="Rename" onPress={() => onForm('rename')} />
        <LinkButton title="Apply to other sections" onPress={() => onForm('apply')} />
        {v.state === 'DRAFT' ? <LinkButton title="Archive" onPress={() => archive.mutate(undefined)} /> : null}
        {v.state === 'ARCHIVED' && !v.everActive ? <LinkButton title="Restore" onPress={() => restore.mutate(undefined)} /> : null}
        {v.canDelete && !v.isActive ? <LinkButton title="Delete" color={palette.red} onPress={() => confirm('Delete this draft?', `${v.timetableName} and its ${v.slotCount} slot(s).`, 'Delete', () => drop.mutate(undefined))} /> : null}
      </View>
      <ErrorLine error={check.error ?? activate.error ?? archive.error ?? restore.error ?? drop.error} />
      {c ? (
        <>
          <Text variant="label">{c.canActivate ? 'No problems: this timetable can be activated.' : `${c.errors.length} problem(s) to fix before it can be activated.`}</Text>
          {c.errors.map((e, i) => (
            <ErrorLine key={i} error={e.message} />
          ))}
          {c.warnings.map((w, i) => (
            <Muted key={i}>{w.message}</Muted>
          ))}
        </>
      ) : null}
    </>
  );
}

export function AdminTimetable() {
  const router = useRouter();
  const years = useLookup(['years'], getAcademicYears);
  const [pickedYear, setYear] = useState<number | null>(null);
  const year = pickedYear ?? years.data?.find((y) => y.isCurrent)?.academicYearId ?? years.data?.[0]?.academicYearId ?? null;
  const closed = !!years.data?.find((y) => y.academicYearId === year)?.isClosed;
  const sections = useLookup(['year-sections', year], () => getSections(year!), !!year);
  const [sectionId, setSection] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [day, setDay] = useState(1);
  const [form, setForm] = useState<{ kind: 'slot'; slot: Slot } | { kind: 'new' | 'copy' | 'rename' | 'apply' } | null>(null);
  const close = useCallback(() => setForm(null), []);
  useCloseOnBack(form !== null, close);

  const list = useLookup(['timetables', sectionId, year], () => api.getVersions(sectionId!, year!), !!sectionId && !!year);
  const versions = list.data ?? [];
  const current = versions.find((v) => v.timetableId === picked) ?? versions.find((v) => v.isActive) ?? versions[0];
  const grid = useLookup(['timetable-grid', current?.timetableId], () => api.getVersionGrid(current!.timetableId), !!current);
  const g = grid.data;
  const section = sections.data?.find((s) => s.sectionId === sectionId);
  const siblings = (sections.data ?? []).filter((s) => s.className === section?.className && s.sectionId !== sectionId && s.statusName !== 'Inactive');
  const editable = !closed && g?.timetableState !== 'ARCHIVED';
  const shownDay = g?.days.find((d) => d.dayOfWeek === day) ?? g?.days[0];

  return (
    <AppScreen header={<PageHeader back title="Timetable" subtitle={section ? `${section.className} ${section.sectionName}` : 'Each section’s week'} />}>
      {form && current && form.kind === 'slot' ? (
        <SlotForm slot={form.slot} timetableId={current.timetableId} sectionId={sectionId!} yearId={year!} done={close} />
      ) : form && form.kind === 'apply' && current ? (
        <ApplyForm version={current} siblings={siblings} done={close} />
      ) : form && form.kind !== 'slot' && form.kind !== 'apply' ? (
        <NameForm
          version={form.kind === 'new' ? null : (current ?? null)}
          rename={form.kind === 'rename'}
          sectionId={sectionId!}
          yearId={year!}
          versions={versions}
          done={(id) => {
            if (id) setPicked(id);
            setForm(null);
          }}
        />
      ) : (
        <>
          <Button title="Periods (bell schedule)" variant="secondary" icon="clock" onPress={() => router.push('/(admin)/periods' as Href)} />
          <Select
            label="Academic year"
            value={year}
            onChange={(v) => {
              setYear(v);
              setSection(null);
              setPicked(null);
            }}
            options={(years.data ?? []).map((y) => ({ value: y.academicYearId, label: y.yearName }))}
          />
          <Select
            label="Section"
            value={sectionId}
            onChange={(v) => {
              setSection(v);
              setPicked(null);
            }}
            options={[...(sections.data ?? [])]
              .filter((s) => s.statusName !== 'Inactive')
              .sort((a, b) => a.classSequenceOrder - b.classSequenceOrder || a.sectionName.localeCompare(b.sectionName))
              .map((s) => ({ value: s.sectionId, label: `${s.className} ${s.sectionName}` }))}
          />
          {sectionId ? (
            <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
              {closed ? <Muted>This academic year is closed, so its timetables cannot be changed.</Muted> : <Button title="New timetable" variant="secondary" icon="plus" onPress={() => setForm({ kind: 'new' })} />}
              {current ? (
                <Panel style={{ gap: 8 }}>
                  <Select label="Timetable" value={current.timetableId} onChange={setPicked} options={versions.map((v) => ({ value: v.timetableId, label: `${v.timetableName} (${STATE[v.state]})` }))} />
                  <Muted>
                    {current.scheduleName} · {current.slotCount} slot(s){current.needsTeacherCount ? ` · ${current.needsTeacherCount} need a teacher` : ''}
                  </Muted>
                  {closed ? null : <VersionActions key={current.timetableId} version={current} onForm={(kind) => setForm({ kind })} />}
                  {versions.some((v) => v.isActive) ? null : <ErrorLine error="No timetable is active, so this section shows an empty timetable to everyone." />}
                </Panel>
              ) : (
                <Muted>No timetable yet.</Muted>
              )}
              {current && g && shownDay ? (
                <>
                  <Select label="Day" value={shownDay.dayOfWeek} onChange={setDay} options={g.days.map((d) => ({ value: d.dayOfWeek, label: d.name }))} />
                  {g.rows.length === 0 ? <Muted>No periods are set up yet.</Muted> : null}
                  {g.rows.map((row) => {
                    const p = row.period;
                    const cell = row.cells.find((c) => c.dayOfWeek === shownDay.dayOfWeek);
                    const time = `${formatTime(p.startTime)} to ${formatTime(p.endTime)}`;
                    if (p.slotType === 'BREAK') return <Muted key={p.periodId}>{`${p.label ?? 'Break'} · ${time}`}</Muted>;
                    const e = cell?.entry;
                    return (
                      <Panel key={p.periodId} style={{ gap: 4 }}>
                        <Text variant="body" weight="bold" color={palette.ink}>
                          {p.periodNumber}. {e ? e.subjectName : 'Free'}
                        </Text>
                        <Muted>{[time, e ? e.employeeName || 'No teacher yet' : null, e?.roomNo ? `Room ${e.roomNo}` : null].filter(Boolean).join(' · ')}</Muted>
                        {editable && cell && cell.applies !== false ? (
                          <View style={{ flexDirection: 'row' }}>
                            <LinkButton
                              title={e ? 'Change' : 'Assign'}
                              onPress={() => setForm({ kind: 'slot', slot: { dayOfWeek: shownDay.dayOfWeek, dayName: shownDay.name, periodId: p.periodId, periodNumber: p.periodNumber, entry: e ?? null } })}
                            />
                          </View>
                        ) : null}
                      </Panel>
                    );
                  })}
                </>
              ) : null}
              <ErrorLine error={grid.error} />
            </QueryState>
          ) : (
            <Muted>Choose a section to see its timetable.</Muted>
          )}
        </>
      )}
    </AppScreen>
  );
}
