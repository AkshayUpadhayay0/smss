import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { useIsOpen } from '../../lock/queries';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { academicYearName, COPY_PARTS, defaultSource, plural, usageText } from './rules';

const STATE = { CLOSED: 'Closed', CURRENT: 'Current', UPCOMING: 'Upcoming', PAST: 'Past', IN_SESSION: 'In session' } as const;

function YearForm({ year, today, done }: { year: api.Year | null; today: string; done: (created?: api.Year) => void }) {
  const [start, setStart] = useState(year?.startDate.slice(0, 10) ?? '');
  const [end, setEnd] = useState(year?.endDate.slice(0, 10) ?? '');
  const name = academicYearName(start, end);
  const save = useAdminAction(() => api.saveYear(year?.academicYearId ?? null, { yearName: name!, startDate: start, endDate: end }));
  useCloseOnBack(true, () => done());
  return (
    <Panel style={{ gap: 12 }}>
      <DateField label="Start date" value={start || null} initial={today} onChange={setStart} />
      <DateField label="End date" value={end || null} initial={start || today} min={start || undefined} onChange={setEnd} />
      <Text variant="body">Year name: {name ?? '-'}</Text>
      {start && end && !name ? <ErrorLine error="The end date must be after the start, in the same or the next calendar year." /> : null}
      <ErrorLine error={save.error} />
      <Button title={year ? 'Save' : 'Create year'} disabled={!name} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: (saved) => done(year ? undefined : saved) })} />
      <Button title="Cancel" variant="ghost" onPress={() => done()} />
    </Panel>
  );
}

/** Copies an earlier year's setup into this one: choose, preview, copy. Only adds what is missing. */
function CopyWizard({ target, years, done }: { target: api.Year; years: api.Year[]; done: () => void }) {
  const open = useIsOpen();
  const parts = COPY_PARTS.filter((p) => !p.feature || open(p.feature));
  const [source, setSource] = useState<number | null>(defaultSource(target, years)?.academicYearId ?? null);
  const [picked, setPicked] = useState<api.CopyPart[]>(() => parts.filter((p) => !p.optIn).map((p) => p.part));
  const [percent, setPercent] = useState('0');
  const fees = picked.includes('FEE_STRUCTURES');
  const raise = fees ? Number(percent || 0) : 0;
  const percentOk = Number.isFinite(raise) && raise >= 0 && raise <= 100;
  const chosen = parts.filter((p) => picked.includes(p.part)).map((p) => p.part);
  const preview = useAdminAction(() => api.previewCopy(target.academicYearId, source!, chosen, raise));
  const apply = useAdminAction(() => api.applyCopy(target.academicYearId, source!, chosen, raise));
  const result = apply.data ?? preview.data;
  const total = result?.parts.reduce((n, p) => n + p.created, 0) ?? 0;
  useCloseOnBack(true, done);
  if (result)
    return (
      <>
        <Panel style={{ gap: 6 }}>
          <Text variant="body" weight="bold">
            {apply.data
              ? total === 0
                ? `Nothing new: ${result.targetYearName} already had everything you chose.`
                : `${plural(total, 'row')} added to ${result.targetYearName}.`
              : `Preview from ${result.sourceYearName}: ${plural(total, 'row')} would be added. Nothing has been saved yet.`}
          </Text>
        </Panel>
        {result.parts.map((p) => (
          <Panel key={p.part} style={{ gap: 4 }}>
            <Text variant="body" weight="bold" color={palette.ink}>
              {p.label}: {p.created}
            </Text>
            {p.details.concat(p.notes).map((d) => (
              <Muted key={d.kind}>
                {d.count} {d.kind}
              </Muted>
            ))}
            {p.samples?.map((s) => <Muted key={s}>{s}</Muted>)}
            {p.skippedExisting ? <Muted>{p.skippedExisting} already there</Muted> : null}
            {p.skipped.map((s) => (
              <Muted key={s.reason}>
                Left out, {s.count}: {s.reason}
                {s.examples.length ? ` (${s.examples.join(', ')})` : ''}
              </Muted>
            ))}
          </Panel>
        ))}
        <ErrorLine error={apply.error} />
        {apply.data ? (
          <Button title="Close" onPress={done} />
        ) : (
          <>
            <Button title={total === 0 ? 'Nothing to copy, run anyway' : 'Copy now'} loading={apply.isPending} onPress={() => apply.mutate(undefined)} />
            <Button title="Back" variant="ghost" onPress={() => preview.reset()} />
          </>
        )}
      </>
    );
  return (
    <Panel style={{ gap: 12 }}>
      <Muted>Only adds what is missing in {target.yearName}: nothing already there is changed, and students, their fees and attendance are never copied.</Muted>
      <Select label="Copy from" value={source} onChange={setSource} options={years.filter((y) => y.academicYearId !== target.academicYearId).map((y) => ({ value: y.academicYearId, label: y.yearName }))} />
      {parts.map((p) => (
        <View key={p.part}>
          <Toggle label={p.label} value={picked.includes(p.part)} onChange={(on) => setPicked((l) => (on ? [...l, p.part] : l.filter((x) => x !== p.part)))} />
          <Muted>{p.hint}</Muted>
        </View>
      ))}
      {fees ? <Input label="Raise every fee amount by (%)" keyboardType="numeric" value={percent} onChangeText={setPercent} error={percentOk ? null : 'Enter a number from 0 to 100.'} /> : null}
      <ErrorLine error={preview.error} />
      <Button title="Preview" disabled={source === null || !chosen.length || !percentOk} loading={preview.isPending} onPress={() => preview.mutate(undefined)} />
      <Button title="Not now" variant="ghost" onPress={done} />
    </Panel>
  );
}

/** Students enrolled in the year who have no fees yet. */
function AssignFees({ year, done }: { year: api.Year; done: () => void }) {
  const preview = useLookup(['setup-fee-repair', year.academicYearId], () => api.getMissingFees(year.academicYearId));
  const [fromStart, setFromStart] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState('');
  const run = useAdminAction(() => api.assignMissingFees(year.academicYearId, { chargeFromYearStart: fromStart, confirmBackdating: fromStart && confirmed, reason: fromStart ? reason.trim() : null }));
  useCloseOnBack(true, done);
  const p = preview.data;
  const r = run.data;
  if (r)
    return (
      <Panel style={{ gap: 8 }}>
        <Text variant="body" weight="bold">
          {r.assigned === 0 && !r.failed.length ? 'Nobody needed fees assigned.' : `Fees assigned to ${plural(r.assigned, 'student')}${r.backdated ? ', from the year’s start' : ''}.`}
        </Text>
        {r.skippedNoStructure ? <Muted>{plural(r.skippedNoStructure, 'student')} left out: their class has no fee structure.</Muted> : null}
        {r.remaining ? <Muted>{plural(r.remaining, 'more student')} still need fees: run this again.</Muted> : null}
        {r.failed.map((f) => (
          <ErrorLine key={f.studentId} error={`${f.studentName} (${f.studentId}, ${f.className}): ${f.reason}`} />
        ))}
        <Button title="Close" onPress={done} />
      </Panel>
    );
  return (
    <QueryState loading={preview.isPending} error={preview.error} onRetry={() => void preview.refetch()}>
      {p ? (
        <Panel style={{ gap: 10 }}>
          <Text variant="body">
            {p.missingCount === 0 ? `Every enrolled student already has fees for ${p.yearName}.` : `${plural(p.missingCount, 'enrolled student')} without fees for ${p.yearName}. Fees would be assigned to ${p.wouldAssign}.`}
          </Text>
          {p.missingCount > 0 && p.wouldAssign === p.maxPerRun ? <Muted>One run takes up to {p.maxPerRun} students; run it again for the rest.</Muted> : null}
          {p.classesWithoutStructure.length ? (
            <Muted>No fee structure, so left out: {p.classesWithoutStructure.map((c) => `${c.className} (${c.students})`).join(', ')}.</Muted>
          ) : null}
          {p.wouldAssign > 0 ? (
            <>
              <Muted>Optional fees chosen last year carry over.</Muted>
              {p.yearStarted && p.backdatingAllowed ? (
                <>
                  <Toggle label={`Charge from the year’s start (${formatFull(p.yearStart)})`} value={fromStart} onChange={setFromStart} />
                  <Muted>Without this, fees are charged from today and nothing is back-dated.</Muted>
                  {fromStart ? (
                    <>
                      <Toggle label="I confirm: dues dated before today will be created" value={confirmed} onChange={setConfirmed} />
                      <Input label="Reason" multiline maxLength={500} value={reason} onChangeText={setReason} />
                    </>
                  ) : null}
                </>
              ) : (
                <Muted>{p.yearStarted ? 'Fees are charged from today.' : 'Fees are charged from the year’s start.'}</Muted>
              )}
              <ErrorLine error={run.error} />
              <Button title="Assign fees" disabled={fromStart && !(confirmed && reason.trim())} loading={run.isPending} onPress={() => confirm('Assign fees?', `Dues are created for ${p.wouldAssign} student(s).`, 'Assign', () => run.mutate(undefined))} />
            </>
          ) : null}
          <Button title="Close" variant="ghost" onPress={done} />
        </Panel>
      ) : null}
    </QueryState>
  );
}

type Open = { kind: 'form'; year: api.Year | null } | { kind: 'copy' | 'fees'; year: api.Year } | null;

export function AdminYears() {
  const open = useIsOpen();
  const years = useLookup(['setup-years'], api.getYears);
  const dashboard = useSchoolAdminDashboard();
  const [panel, setPanel] = useState<Open>(null);
  const act = useAdminAction(({ id, action }: { id: number; action: 'toggle-status' | 'reopen' | 'set-current' | 'close' }) => (action === 'close' ? api.closeYear(id) : api.yearAction(id, action)));
  const run = (y: api.Year, action: 'toggle-status' | 'reopen' | 'set-current' | 'close', title: string, message: string, button: string) =>
    confirm(title, message, button, () => act.mutate({ id: y.academicYearId, action }));
  const list = [...(years.data ?? [])].sort((a, b) => b.startDate.localeCompare(a.startDate));
  return (
    <AppScreen header={<PageHeader back title="Academic years" />} onRefresh={() => void years.refetch()} refreshing={years.isRefetching}>
      {panel?.kind === 'form' ? (
        <YearForm
          year={panel.year}
          today={dashboard.data?.today ?? list[0]?.startDate.slice(0, 10) ?? '2000-01-01'}
          done={(created) => setPanel(created && list.length > 0 && created.statusName === 'Active' ? { kind: 'copy', year: created } : null)}
        />
      ) : panel?.kind === 'copy' ? (
        <CopyWizard target={panel.year} years={list} done={() => setPanel(null)} />
      ) : panel?.kind === 'fees' ? (
        <AssignFees year={panel.year} done={() => setPanel(null)} />
      ) : (
        <>
          <Button title="Add academic year" icon="plus" onPress={() => setPanel({ kind: 'form', year: null })} />
          <ErrorLine error={act.error} />
          <QueryState loading={years.isPending} error={years.error} onRetry={() => void years.refetch()}>
            {list.length ? null : <Muted>No academic years yet. Add your first one.</Muted>}
            {list.map((y) => {
              const active = y.statusName === 'Active';
              return (
                <Panel key={y.academicYearId} style={{ gap: 4 }}>
                  <Heading>{y.yearName}</Heading>
                  <Muted>
                    {formatFull(y.startDate.slice(0, 10))} to {formatFull(y.endDate.slice(0, 10))} · {STATE[y.state] ?? y.state}
                    {active ? '' : ' · Inactive'}
                  </Muted>
                  {usageText(y.usage) ? <Muted>In use: {usageText(y.usage)}</Muted> : null}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 }}>
                    <LinkButton title="Edit" onPress={() => setPanel({ kind: 'form', year: y })} />
                    {active && !y.isClosed ? <LinkButton title="Copy setup" onPress={() => setPanel({ kind: 'copy', year: y })} /> : null}
                    {active && !y.isClosed && open('FEE_SETUP') ? <LinkButton title="Assign fees" onPress={() => setPanel({ kind: 'fees', year: y })} /> : null}
                    {active && !y.isCurrent && !y.isClosed ? (
                      <LinkButton title="Set as current" onPress={() => run(y, 'set-current', 'Set as current year?', `"${y.yearName}" becomes the current academic year. The year that is current now no longer is.`, 'Set as current')} />
                    ) : null}
                    {y.isClosed ? (
                      <LinkButton title="Reopen" onPress={() => run(y, 'reopen', 'Reopen academic year?', `"${y.yearName}" will accept changes again.`, 'Reopen')} />
                    ) : !y.isCurrent ? (
                      <LinkButton
                        title="Close year"
                        color={palette.red}
                        onPress={() => run(y, 'close', 'Close academic year?', `"${y.yearName}": its classes, class teachers, timetable, attendance, homework, tests and new admissions can no longer be changed. Fees and reports stay, and you can reopen it.`, 'Close year')}
                      />
                    ) : null}
                    <LinkButton
                      title={active ? 'Deactivate' : 'Activate'}
                      color={active ? palette.red : undefined}
                      onPress={() => run(y, 'toggle-status', `${active ? 'Deactivate' : 'Activate'} academic year?`, `"${y.yearName}" will be marked ${active ? 'Inactive. Nothing is deleted.' : 'Active again.'}`, active ? 'Deactivate' : 'Activate')}
                    />
                  </View>
                </Panel>
              );
            })}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
