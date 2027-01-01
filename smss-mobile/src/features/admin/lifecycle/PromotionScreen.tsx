import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { getAcademicYears } from '../../../api/adminDaily';
import * as api from '../../../api/adminLifecycle';
import type { Decision, DecisionInput, FoundStudent, PromotionPreview, PromotionResult, PromotionRow } from '../../../api/adminLifecycle';
import { getClasses, getClassSections } from '../../../api/adminPeople';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { useIsOpen } from '../../lock/queries';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Heading, ListItem, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { adminColors } from '../theme';
import { AdminScreen, confirm, PageHeader, Panel } from '../ui';
import { ReasonAction, StudentPicker } from './parts';
import { defaultYears, longEnough, willDo } from './rules';

const DECISIONS: { value: Decision | ''; label: string }[] = [
  { value: '', label: 'No decision yet' },
  { value: 'PROMOTE', label: 'Promote' },
  { value: 'REPEAT', label: 'Repeat' },
  { value: 'PASS_OUT', label: 'Pass out' },
  { value: 'LEAVE', label: 'Leave' },
];
const STATUS: Record<PromotionRow['status'], string> = {
  READY: 'Ready',
  BLOCKED: 'Blocked: dues',
  NEEDS_ATTENTION: 'Needs attention',
  NO_DECISION: 'No decision yet',
  ALREADY_ENROLLED: 'Already enrolled',
  ALREADY_RECORDED: 'Already recorded',
};

function Student({ row, preview, edit, override, onOverride }: { row: PromotionRow; preview: PromotionPreview; edit: (patch: Partial<DecisionInput>) => void; override: boolean; onOverride: (on: boolean) => void }) {
  const [roll, setRoll] = useState<string | null>(null);
  const editable = row.status !== 'ALREADY_ENROLLED' && row.status !== 'ALREADY_RECORDED';
  const sections = preview.targetOptions.find((c) => c.classId === row.target?.classId)?.sections ?? [];
  return (
    <Panel style={{ gap: 8 }}>
      <Text variant="body" weight="bold" color={adminColors.ink}>
        {row.studentName}
      </Text>
      <Muted>
        {row.admissionNumber} · {row.sourceSectionName} · roll {row.sourceRollNumber ?? '-'} · {STATUS[row.status]}
      </Muted>
      {editable ? (
        <Select label={row.decisionSource === 'TEACHER' ? 'Decision (from the class teacher)' : 'Decision'} value={row.decision ?? ''} options={DECISIONS} onChange={(v) => edit({ decision: v || null, toClassId: null, toSectionId: null, rollNumber: null })} />
      ) : null}
      {editable && row.target ? (
        <>
          <Select
            label="Into class"
            disabled={row.decision === 'REPEAT'}
            value={row.target.classId}
            options={preview.targetOptions.map((c) => ({ value: c.classId, label: c.className }))}
            onChange={(toClassId) => edit({ toClassId, toSectionId: null, rollNumber: null })}
          />
          <Select
            label="Into section"
            value={row.target.sectionId}
            options={sections.map((s) => ({ value: s.sectionId, label: `${s.sectionName}${s.maxStrength ? ` (${s.enrolled}/${s.maxStrength})` : ''}` }))}
            onChange={(toSectionId) => edit({ toClassId: row.target!.classId, toSectionId, rollNumber: null })}
          />
          <Input
            label="New roll number"
            value={roll ?? row.rollNumber ?? ''}
            onChangeText={setRoll}
            onEndEditing={() => {
              if (roll !== null && roll.trim() !== (row.rollNumber ?? '')) edit({ toClassId: row.target!.classId, toSectionId: row.target!.sectionId, rollNumber: roll.trim() || null });
              setRoll(null);
            }}
          />
        </>
      ) : null}
      {row.outstanding > 0 ? (
        <>
          <Text variant="label" color={adminColors.red}>
            {inr(row.outstanding)} due
          </Text>
          {row.dues.map((d) => (
            <Muted key={d.feeDueId}>
              {d.feeType} · {formatFull(d.dueDate.slice(0, 10))} · {inr(d.outstanding)}
            </Muted>
          ))}
          {row.status === 'BLOCKED' ? <Toggle label="Override the dues block" value={override} onChange={onOverride} /> : null}
        </>
      ) : null}
      {row.issues.map((i) => (
        <ErrorLine key={i} error={i} />
      ))}
      {row.notes.map((n) => (
        <Muted key={n}>{n}</Muted>
      ))}
    </Panel>
  );
}

function Result({ r, again }: { r: PromotionResult; again: () => void }) {
  return (
    <Panel style={{ gap: 6 }}>
      <Text variant="body" weight="bold" color={adminColors.ink}>
        {r.batchId === null ? 'Nothing was changed: nobody could be promoted.' : `${r.promoted} promoted, ${r.repeated} repeating, ${r.passedOut} passed out, ${r.left} left.`}
      </Text>
      <Muted>
        Fees assigned to {r.feesAssigned}
        {r.feesNoStructure ? ` · ${r.feesNoStructure} got no fees (no fee structure)` : ''}
        {r.transportCarried ? ` · transport carried for ${r.transportCarried}` : ''}
      </Muted>
      {r.feeFailures.map((f) => (
        <ErrorLine key={f.studentId} error={`Fees not assigned: ${f.studentName}: ${f.reason}`} />
      ))}
      {(r.transportSkipped ?? []).map((f) => (
        <Muted key={f.studentId}>
          Transport not carried: {f.studentName}: {f.reason}
        </Muted>
      ))}
      {r.items
        .filter((i) => i.outcome === 'SKIPPED')
        .map((i) => (
          <Muted key={i.studentId}>
            Left out: {i.studentName}: {i.reason}
          </Muted>
        ))}
      <Button title="Preview again" variant="secondary" onPress={again} />
    </Panel>
  );
}

function Run() {
  const open = useIsOpen();
  const today = useSchoolAdminDashboard().data?.today;
  const years = useLookup(['years'], getAcademicYears);
  const [pickedSource, setSource] = useState<number | null>(null);
  const [pickedTarget, setTarget] = useState<number | null>(null);
  const defaults = defaultYears(years.data ?? []);
  const source = pickedSource ?? defaults.source;
  const target = pickedTarget ?? defaults.target;
  const [classId, setClassId] = useState<number | null>(null);
  const [sectionId, setSectionId] = useState(0);
  const [date, setDate] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const [edits, setEdits] = useState<Record<string, DecisionInput>>({});
  const [overrides, setOverrides] = useState<ReadonlySet<string>>(new Set());
  const [reason, setReason] = useState('');
  const [ack, setAck] = useState(false);
  const [backdate, setBackdate] = useState(false);
  const [carry, setCarry] = useState(false);
  const [result, setResult] = useState<PromotionResult | null>(null);

  const classes = useLookup(['classes', source], () => getClasses(source!), !!source);
  const sections = useLookup(['class-sections', source], () => getClassSections(source!), !!source);
  const request = source && target && classId ? { sourceYearId: source, targetYearId: target, classId, sectionId: sectionId || null, promotionDate: date, decisions: Object.values(edits) } : null;
  const preview = useQuery({
    queryKey: ['admin', 'promotion-preview', request],
    queryFn: () => api.previewPromotion(request!),
    enabled: asked && !!request && !result,
    placeholderData: keepPreviousData,
  });
  const p = asked && !result ? preview.data : undefined;

  const doing = p ? willDo(p, overrides) : [];
  const placing = !!p?.targetYearStarted && doing.some((x) => x.target);
  const needsReason = overrides.size > 0 || placing;
  const blocked = !p || preview.isFetching || !doing.length || (p.needsFeeAcknowledgement && !ack) || (needsReason && !longEnough(reason)) || (placing && !backdate);
  const carried = doing.filter((x) => x.target && x.transportArea && !x.transportSkipReason);

  const save = useAdminAction(() =>
    api.runPromotion({
      ...request!,
      confirm: true,
      overrideReason: longEnough(reason) ? reason.trim() : null,
      overrideStudentIds: p!.rows.filter((x) => x.status === 'BLOCKED' && overrides.has(x.studentId)).map((x) => x.studentId),
      acknowledgeNoFeeStructure: p!.needsFeeAcknowledgement && ack,
      confirmBackdating: placing && backdate,
      carryTransport: open('TRANSPORT') && carry,
    }),
  );

  /** A change of years, class, section or date starts over: the old edits belonged to the old choice. */
  function reset() {
    setAsked(false);
    setEdits({});
    setOverrides(new Set());
    setResult(null);
    save.reset();
  }
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    reset();
  };
  const yearOptions = (years.data ?? []).map((y) => ({ value: y.academicYearId, label: `${y.yearName}${y.isCurrent ? ' (current)' : ''}` }));

  return (
    <>
      <Select label="From year" value={source} onChange={change(setSource)} options={yearOptions} />
      <Select label="Into year" value={target} onChange={change(setTarget)} options={yearOptions} />
      <Select
        label="Class"
        value={classId}
        onChange={(v) => {
          setClassId(v);
          setSectionId(0);
          reset();
        }}
        options={(classes.data ?? []).map((c) => ({ value: c.classId, label: c.className }))}
      />
      <Select
        label="Section"
        value={sectionId}
        onChange={change(setSectionId)}
        options={[{ value: 0, label: 'All sections' }, ...(sections.data ?? []).filter((s) => s.classId === classId).map((s) => ({ value: s.sectionId, label: s.sectionName }))]}
      />
      {today ? <DateField label="Promotion date (today if not chosen)" value={date} initial={today} onChange={change(setDate)} /> : null}
      <Muted>The date is also the dues cutoff. A run takes up to 500 students: choose a section for a bigger class.</Muted>
      {source === target && source ? <ErrorLine error="Choose two different years." /> : null}
      <Button title="Preview" disabled={!request || source === target} loading={asked && preview.isFetching} onPress={() => (asked ? void preview.refetch() : setAsked(true))} />

      {result ? <Result r={result} again={() => { reset(); setAsked(true); }} /> : null}

      {asked && !result ? (
        <QueryState loading={preview.isPending} error={preview.error} onRetry={() => void preview.refetch()} empty={p?.rows.length === 0 ? { title: 'No students to promote', icon: 'users' } : null}>
          {p ? (
            <>
              <Panel style={{ gap: 4 }}>
                <Text variant="label">
                  {p.sourceYearName} into {p.targetYearName}. {p.isLastClass ? 'This is the last class.' : `Next class: ${p.nextClassName}.`}
                </Text>
                <Muted>
                  {p.counts.ready} ready · {p.counts.blocked} blocked · {p.counts.needsAttention} need attention · {p.counts.noDecision} no decision · {p.counts.alreadyEnrolled + p.counts.alreadyRecorded} skipped · {p.counts.total} in all
                </Muted>
              </Panel>
              {p.rows.map((row) => (
                <Student
                  key={row.studentId}
                  row={row}
                  preview={p}
                  override={overrides.has(row.studentId)}
                  onOverride={(on) => {
                    const next = new Set(overrides);
                    if (on) next.add(row.studentId);
                    else next.delete(row.studentId);
                    setOverrides(next);
                  }}
                  edit={(patch) => setEdits({ ...edits, [row.studentId]: { ...(edits[row.studentId] ?? { studentId: row.studentId, decision: row.decision }), ...patch } })}
                />
              ))}
              {p.needsFeeAcknowledgement ? <Toggle label={`I understand ${p.classesWithoutFeeStructure.join(', ')} has no fee structure: those students get no fees`} value={ack} onChange={setAck} /> : null}
              {placing ? <Toggle label={`Charge fees from ${formatFull(p.targetYearStart.slice(0, 10))}: dues already past are created and logged`} value={backdate} onChange={setBackdate} /> : null}
              {needsReason ? <Input label="Reason for the run (at least 10 characters)" multiline maxLength={500} value={reason} onChangeText={setReason} /> : null}
              {open('TRANSPORT') ? <Toggle label={`Carry transport assignment: ${carried.length} student(s), ${inr(carried.reduce((s, x) => s + (x.transportFee ?? 0), 0))} per period`} value={carry} onChange={setCarry} /> : null}
              <ErrorLine error={save.error} />
              <Muted>
                {doing.length} student(s) would be done{overrides.size ? ` (${overrides.size} overridden)` : ''}.
              </Muted>
              <Button
                title="Promote now"
                disabled={blocked}
                loading={save.isPending}
                onPress={() => confirm('Promote these students?', `${doing.length} student(s) move from ${p.sourceYearName} into ${p.targetYearName}.`, 'Promote', () => save.mutate(undefined, { onSuccess: setResult }))}
              />
            </>
          ) : null}
        </QueryState>
      ) : null}
    </>
  );
}

function Pending() {
  const list = useLookup(['pending-promotion'], api.getPendingPromotion);
  const d = list.data;
  return (
    <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={d && d.total === 0 ? { title: 'Nothing is waiting for promotion', icon: 'check-circle' } : null}>
      {d?.hasPair ? (
        <Muted>
          {d.sourceYearName} into {d.targetYearName}: {d.total} not yet promoted; {d.blocked} blocked by dues.
        </Muted>
      ) : null}
      {(d?.rows ?? []).map((r) => (
        <ListItem key={r.studentId} title={r.studentName} lines={[`${r.className} ${r.sectionName}`, r.status === 'BLOCKED' ? 'Blocked: dues' : 'No decision yet']} right={r.outstanding > 0 ? inr(r.outstanding) : null} />
      ))}
    </QueryState>
  );
}

function Correct() {
  const years = useLookup(['years'], getAcademicYears);
  const [picked, setYear] = useState<number | null>(null);
  const year = picked ?? defaultYears(years.data ?? []).source;
  const [student, setStudent] = useState<FoundStudent | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const check = useLookup(['promotion-fix', student?.studentId, year], () => api.checkPromotionCorrection(student!.studentId, year!), !!student && !!year);
  const save = useAdminAction((reason: string) => api.correctPromotion(student!.studentId, year!, reason));
  const c = student ? check.data : undefined;
  return (
    <>
      <Muted>Undo one student’s promotion, only while nothing has been recorded for them in the new year.</Muted>
      <Select
        label="Promoted from"
        value={year}
        onChange={(v) => {
          setYear(v);
          setStudent(null);
        }}
        options={(years.data ?? []).map((y) => ({ value: y.academicYearId, label: y.yearName }))}
      />
      {year ? <StudentPicker scope="PROMOTION_OUTCOME" yearId={year} value={student} onChange={(s) => { setStudent(s); setMessage(null); }} /> : null}
      {message ? (
        <Text variant="label" color={adminColors.green}>
          {message}
        </Text>
      ) : null}
      {student ? (
        <QueryState loading={check.isPending} error={check.error} onRetry={() => void check.refetch()}>
          {c?.canCorrect ? (
            <>
              <Text variant="label">
                The outcome {c.outcome} in {c.sourceYearName} will be cleared.
                {c.willRemove.enrolment
                  ? ` The enrolment in ${c.willRemove.newYearName} (${c.willRemove.className} ${c.willRemove.sectionName}) is removed with ${c.willRemove.feeItems} fee item(s) and ${c.willRemove.dues} due(s) (${inr(c.willRemove.duesAmount)}).`
                  : ' There is no new-year enrolment to remove.'}
              </Text>
              <ReasonAction
                label="Reason"
                button="Correct this promotion"
                busy={save.isPending}
                error={save.error}
                onRun={(reason) =>
                  save.mutate(reason, {
                    onSuccess: () => {
                      setStudent(null);
                      setMessage(`${c.studentName} can be promoted again.`);
                    },
                  })
                }
              />
            </>
          ) : c ? (
            <>
              <Heading>Cannot be corrected</Heading>
              {c.blockers.map((b) => (
                <ErrorLine key={b} error={b} />
              ))}
            </>
          ) : null}
        </QueryState>
      ) : null}
    </>
  );
}

export function AdminPromotion() {
  const [tab, setTab] = useState<'run' | 'pending' | 'correct'>('run');
  return (
    <AdminScreen header={<PageHeader back title="Promotion" subtitle="Move a class into the next year" />}>
      <Segmented
        options={[
          { value: 'run', label: 'Promote' },
          { value: 'pending', label: 'Pending' },
          { value: 'correct', label: 'Correct' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'run' ? <Run /> : tab === 'pending' ? <Pending /> : <Correct />}
    </AdminScreen>
  );
}
