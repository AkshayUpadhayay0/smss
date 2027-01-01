import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminExams';
import type { Completeness, TermStudent, YearStudent } from '../../../api/adminExams';
import { ApiError } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, useSchoolAdminDashboard } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';
import { ReasonPanel, useSeed } from './parts';
import { useSchemeSection } from './pick';
import { DECISIONS, STATUS_LABEL } from './rules';

type Term = Completeness['terms'][number];

function TermCard({ c, t, done }: { c: Completeness; t: Term; done: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const lock = useAdminAction((confirmExcluded: boolean) => api.lockTerm(t.termId, c.sectionId, confirmExcluded));
  const unlock = useAdminAction((reason: string) => api.unlockTerm(t.termId, c.sectionId, reason));
  function send(confirmExcluded: boolean) {
    lock.mutate(confirmExcluded, {
      onSuccess: done,
      onError: (e) => {
        const data = e instanceof ApiError ? (e.data as { needsConfirmation?: boolean; excluded?: { name: string }[] } | null) : null;
        if (!data?.needsConfirmation) return;
        const names = (data.excluded ?? []).map((x) => x.name);
        confirm('Lock without these students?', `${names.join(', ')} joined after the marks were accepted and have no marks. They are left out of this term's results.`, 'Lock anyway', () => send(true));
      },
    });
  }
  return (
    <Panel style={{ gap: 6 }}>
      <Text variant="body" weight="bold">
        {t.termName}
      </Text>
      <Muted>{t.locked ? 'Locked' : t.readyToLock ? 'Ready to lock' : 'In progress'}</Muted>
      <Muted>
        {t.accepted} of {t.cells} accepted
        {t.submitted ? ` · ${t.submitted} waiting for you` : ''}
        {t.draft ? ` · ${t.draft} in draft` : ''}
        {t.notStarted ? ` · ${t.notStarted} not started` : ''}
      </Muted>
      {t.locked ? <Muted>Unlocking does not reopen accepted marks: each grid is reopened with a reason.</Muted> : t.lastUnlockReason ? <Muted>Last unlocked because: {t.lastUnlockReason}</Muted> : null}
      <LinkButton title={open ? `Hide ${t.termName} subjects` : `Show ${t.termName} subjects`} onPress={() => setOpen((v) => !v)} />
      {open
        ? t.subjects.map((s) => (
            <View key={s.schemeSubjectId}>
              <Text variant="label">{s.subjectName}</Text>
              {t.exams.map((e) => {
                const cell = s.cells.find((x) => x.examId === e.examId);
                if (!cell) return null;
                const missing = cell.missing > 0 && cell.status !== 'NOT_STARTED' ? ` · ${cell.missing} missing` : '';
                return (
                  <LinkButton
                    key={e.examId}
                    title={`${e.name}: ${STATUS_LABEL[cell.status]}${missing}`}
                    onPress={() => router.push({ pathname: '/(admin)/exam-marks', params: { examSubjectId: cell.examSubjectId, sectionId: c.sectionId } } as unknown as Href)}
                  />
                );
              })}
            </View>
          ))
        : null}
      {/* a refusal that asks for confirmation is shown as the question, not as an error */}
      <ErrorLine error={lock.error && !(lock.error instanceof ApiError && lock.error.data) ? lock.error : unlock.error} />
      {c.canLock && !t.locked ? (
        <Button title={`Lock ${t.termName}`} disabled={!t.readyToLock} loading={lock.isPending} onPress={() => confirm('Lock the term?', `Marks, remarks and grades of ${t.termName} can't change until it is unlocked.`, 'Lock', () => send(false))} />
      ) : null}
      {c.canLock && t.locked ? (
        unlocking ? (
          <ReasonPanel label={`Why are you unlocking ${t.termName}?`} button="Unlock now" busy={unlock.isPending} onRun={(r) => unlock.mutate(r, { onSuccess: () => { setUnlocking(false); done(); } })} onCancel={() => setUnlocking(false)} />
        ) : (
          <Button title={`Unlock ${t.termName}`} variant="secondary" onPress={() => setUnlocking(true)} />
        )
      ) : null}
    </Panel>
  );
}

function Activity({ termId, sectionId }: { termId: number; sectionId: number }) {
  const q = useSeed(['activity', termId, sectionId], () => api.getActivity(termId, sectionId));
  const [typed, setTyped] = useState<Record<string, string>>({});
  const d = q.data;
  const save = useAdminAction(async () => {
    const fresh = await api.saveActivity(termId, sectionId, d!.students.flatMap((s) => d!.areas.map((a) => ({ studentId: s.studentId, areaId: a.areaId, gradeCode: typed[`${s.studentId}|${a.areaId}`] ?? s.grades[String(a.areaId)] ?? '' }))));
    q.set(fresh);
    setTyped({});
  });
  return (
    <QueryState loading={q.isPending} error={q.error} onRetry={() => void q.refetch()} empty={d && !d.areas.length ? { title: 'No activity areas are set up yet.' } : null}>
      {d ? (
        <>
          {d.readOnlyReason ? <Muted>{d.readOnlyReason}</Muted> : null}
          {d.students.map((s) => (
            <Panel key={s.studentId} style={{ gap: 8 }}>
              <Text variant="label" weight="bold">
                {s.fullName}
              </Text>
              {d.areas.map((a) => {
                const k = `${s.studentId}|${a.areaId}`;
                return (
                  <Select
                    key={a.areaId}
                    label={`${s.fullName}: ${a.name}`}
                    disabled={!d.canEdit}
                    value={typed[k] ?? s.grades[String(a.areaId)] ?? ''}
                    onChange={(v) => setTyped((t) => ({ ...t, [k]: v }))}
                    options={[{ value: '', label: '—' }, ...a.options.map((o) => ({ value: o.code, label: o.label && o.label !== o.code ? `${o.code} · ${o.label}` : o.code }))]}
                  />
                );
              })}
            </Panel>
          ))}
          <ErrorLine error={save.error} />
          {d.canEdit ? <Button title="Save activity grades" disabled={!Object.keys(typed).length} loading={save.isPending} onPress={() => save.mutate(undefined)} /> : null}
        </>
      ) : null}
    </QueryState>
  );
}

const whole = (text: string) => (text.trim() === '' ? null : Number(text.replace(/\D/g, '')));

function Remarks({ termId, sectionId }: { termId: number; sectionId: number }) {
  const q = useSeed(['remarks', termId, sectionId], () => api.getTermStudents(termId, sectionId));
  const att = useSeed(['attendance', termId, sectionId], () => api.getTermAttendance(termId, sectionId));
  const [typed, setTyped] = useState<Record<string, Partial<TermStudent>>>({});
  const d = q.data;
  const patch = (id: string, part: Partial<TermStudent>) => setTyped((t) => ({ ...t, [id]: { ...t[id], ...part } }));
  const save = useAdminAction(async () => {
    const fresh = await api.saveTermStudents(termId, sectionId, d!.students.map((s) => ({ ...s, ...typed[s.studentId] })));
    q.set(fresh);
    setTyped({});
    void att.refetch();
  });
  return (
    <QueryState loading={q.isPending || att.isPending} error={q.error ?? att.error} onRetry={() => { void q.refetch(); void att.refetch(); }}>
      {d && att.data ? (
        <>
          {d.readOnlyReason ? <Muted>{d.readOnlyReason}</Muted> : null}
          <Muted>
            Attendance {d.attendanceSource === 'MANUAL' ? 'is typed in here' : 'comes from the Attendance module'}: {formatFull(att.data.from)} to {formatFull(att.data.to)}.
          </Muted>
          {att.data.warning ? <Muted>⚠ {att.data.warning}</Muted> : null}
          {d.students.map((original) => {
            const s = { ...original, ...typed[original.studentId] };
            const auto = att.data.students.find((a) => a.studentId === s.studentId);
            return (
              <Panel key={s.studentId} style={{ gap: 8 }}>
                <Text variant="label" weight="bold">
                  {s.fullName}
                </Text>
                {d.attendanceSource === 'MANUAL' ? (
                  <>
                    <Input label={`${s.fullName} working days`} keyboardType="number-pad" maxLength={3} editable={d.canEdit} value={s.manualWorkingDays?.toString() ?? ''} onChangeText={(v) => patch(s.studentId, { manualWorkingDays: whole(v) })} />
                    <Input label={`${s.fullName} present days`} keyboardType="number-pad" maxLength={3} editable={d.canEdit} value={s.manualPresentDays?.toString() ?? ''} onChangeText={(v) => patch(s.studentId, { manualPresentDays: whole(v) })} />
                  </>
                ) : (
                  <Muted>
                    Present {auto?.presentDays ?? '—'} of {auto?.workingDays ?? '—'} days · {auto?.percentage ?? '—'}%
                  </Muted>
                )}
                <Input label={`${s.fullName} conduct`} maxLength={60} editable={d.canEdit} value={s.conduct ?? ''} onChangeText={(conduct) => patch(s.studentId, { conduct })} />
                {d.evaluationMode === 'GRADES' ? <Input label={`${s.fullName} rank`} maxLength={30} editable={d.canEdit} value={s.rankText ?? ''} onChangeText={(rankText) => patch(s.studentId, { rankText })} /> : null}
                <Input label={`${s.fullName} remark`} maxLength={500} multiline editable={d.canEdit} value={s.remark ?? ''} onChangeText={(remark) => patch(s.studentId, { remark })} />
              </Panel>
            );
          })}
          <ErrorLine error={save.error} />
          {d.canEdit ? <Button title="Save remarks and attendance" disabled={!Object.keys(typed).length} loading={save.isPending} onPress={() => save.mutate(undefined)} /> : null}
        </>
      ) : null}
    </QueryState>
  );
}

function Promotion({ schemeId, sectionId }: { schemeId: number; sectionId: number }) {
  const today = useSchoolAdminDashboard().data?.today;
  const q = useSeed(['promotion', schemeId, sectionId], () => api.getYearStudents(schemeId, sectionId));
  const [typed, setTyped] = useState<Record<string, Partial<YearStudent>>>({});
  const d = q.data;
  const patch = (id: string, part: Partial<YearStudent>) => setTyped((t) => ({ ...t, [id]: { ...t[id], ...part } }));
  const save = useAdminAction(async () => {
    const fresh = await api.saveYearStudents(schemeId, sectionId, d!.students.map((s) => ({ ...s, ...typed[s.studentId] })));
    q.set(fresh);
    setTyped({});
  });
  return (
    <QueryState loading={q.isPending} error={q.error} onRetry={() => void q.refetch()}>
      {d ? (
        <>
          {d.readOnlyReason ? <Muted>{d.readOnlyReason}</Muted> : null}
          {d.students.map((original) => {
            const s = { ...original, ...typed[original.studentId] };
            return (
              <Panel key={s.studentId} style={{ gap: 8 }}>
                <Text variant="label" weight="bold">
                  {s.fullName}
                </Text>
                <Select label={`${s.fullName} decision`} disabled={!d.canEdit} value={s.promotionDecision ?? ''} onChange={(v) => patch(s.studentId, { promotionDecision: v || null })} options={DECISIONS} />
                <Input label={`${s.fullName} promoted to`} maxLength={60} editable={d.canEdit} value={s.promotedTo ?? ''} onChangeText={(promotedTo) => patch(s.studentId, { promotedTo })} />
                {d.canEdit && today ? <DateField label={`${s.fullName}: new session begins`} value={s.newSessionDate ?? null} onChange={(newSessionDate) => patch(s.studentId, { newSessionDate })} initial={today} /> : null}
              </Panel>
            );
          })}
          <ErrorLine error={save.error} />
          {d.canEdit ? <Button title="Save promotion" disabled={!Object.keys(typed).length} loading={save.isPending} onPress={() => save.mutate(undefined)} /> : null}
        </>
      ) : null}
    </QueryState>
  );
}

const TABS = [
  { value: 'marks' as const, label: 'Marks' },
  { value: 'activity' as const, label: 'Activity grades' },
  { value: 'remarks' as const, label: 'Remarks and attendance' },
  { value: 'promotion' as const, label: 'Promotion' },
];

function Section({ schemeId, sectionId }: { schemeId: number; sectionId: number }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['value']>('marks');
  const [termId, setTerm] = useState(0);
  const comp = useSeed(['completeness', schemeId, sectionId], () => api.getCompleteness(schemeId, sectionId));
  const c = comp.data;
  const term = c?.terms.find((t) => t.termId === termId) ?? c?.terms[0];
  return (
    <QueryState loading={comp.isPending} error={comp.error} onRetry={() => void comp.refetch()}>
      {c ? (
        <>
          <Select label="Show" value={tab} onChange={setTab} options={TABS} />
          {tab === 'activity' || tab === 'remarks' ? (
            <Select label="Term" value={term?.termId ?? null} onChange={setTerm} options={c.terms.map((t) => ({ value: t.termId, label: t.termName }))} />
          ) : null}
          {tab === 'marks' ? (
            <>
              <Heading>{`${c.className} ${c.sectionName} · ${c.rosterCount} students`}</Heading>
              <LinkButton title="Refresh" onPress={() => void comp.refetch()} />
              {c.terms.map((t) => (
                <TermCard key={t.termId} c={c} t={t} done={() => void comp.refetch()} />
              ))}
            </>
          ) : null}
          {tab === 'activity' && term ? <Activity key={term.termId} termId={term.termId} sectionId={sectionId} /> : null}
          {tab === 'remarks' && term ? <Remarks key={term.termId} termId={term.termId} sectionId={sectionId} /> : null}
          {tab === 'promotion' ? <Promotion schemeId={schemeId} sectionId={sectionId} /> : null}
        </>
      ) : null}
    </QueryState>
  );
}

export function AdminClassReport() {
  const { context, row, picker } = useSchemeSection();
  return (
    <AppScreen header={<PageHeader back title="Class report" />}>
      <QueryState loading={context.isPending} error={context.error} onRetry={() => void context.refetch()} empty={row ? null : { title: 'No section to review yet.' }}>
        {row ? (
          <>
            <Panel style={{ gap: 12 }}>{picker}</Panel>
            <Section key={`${row.schemeId}-${row.sectionId}`} schemeId={row.schemeId} sectionId={row.sectionId} />
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
