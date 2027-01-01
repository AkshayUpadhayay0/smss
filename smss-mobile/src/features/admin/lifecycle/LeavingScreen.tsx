import { useState } from 'react';
import * as api from '../../../api/adminLifecycle';
import type { FoundStudent } from '../../../api/adminLifecycle';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { useIsAdmissionStaff } from '../../admission/access';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { ListItem, Toggle, useLookup, useServerToday } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';
import { ReasonAction, StudentPicker } from './parts';
import { longEnough } from './rules';

function Record({ done }: { done: (message: string) => void }) {
  const today = useServerToday();
  const [student, setStudent] = useState<FoundStudent | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [type, setType] = useState<'LEFT' | 'TRANSFERRED_OUT'>('LEFT');
  const [reason, setReason] = useState('');
  const [override, setOverride] = useState(false);
  const [why, setWhy] = useState('');
  const leavingDate = date ?? today;
  const staff = useIsAdmissionStaff();
  const check = useLookup(['leaving-check', student?.studentId, leavingDate], () => api.checkLeaving(student!.studentId, leavingDate), !!student && !!leavingDate);
  const save = useAdminAction(() =>
    api.recordLeaving({ studentId: student!.studentId, type, leavingDate, reason: reason.trim(), confirm: true, ...(check.data?.requiresOverride ? { overrideDues: true, overrideReason: why.trim() } : {}) }),
  );
  const c = student ? check.data : undefined;
  const blocked = !reason.trim() || (!!c?.requiresOverride && (!override || !longEnough(why)));

  return (
    <>
      <Muted>The student’s login stops working at once and they leave every live class list. Their history stays.</Muted>
      <StudentPicker
        scope="LIVE"
        value={student}
        onChange={(s) => {
          setStudent(s);
          setReason('');
          setOverride(false);
          setWhy('');
          save.reset();
        }}
      />
      {today ? <DateField label="Leaving date" value={leavingDate!} initial={today} onChange={setDate} /> : null}
      {student ? (
        <QueryState loading={check.isPending} error={check.error} onRetry={() => void check.refetch()}>
          {c ? (
            <>
              <Panel style={{ gap: 6 }}>
                <Muted>{[c.className, c.sectionName, c.yearName].filter(Boolean).join(' · ')}</Muted>
                {c.blockers.map((b) => (
                  <ErrorLine key={b} error={b} />
                ))}
                {c.requiresOverride ? <Text variant="label">Unpaid dues up to the leaving date: {inr(c.outstanding)}. They stay owed.</Text> : null}
              </Panel>
              {c.requiresOverride && staff ? <ErrorLine error="Only a School Admin or a Principal can record a leaving with unpaid dues." /> : null}
              {c.canRecord && !(c.requiresOverride && staff) ? (
                <>
                  {c.requiresOverride ? (
                    <>
                      <Toggle label="Record anyway" value={override} onChange={setOverride} />
                      <Input label="Reason for overriding (at least 10 characters)" multiline maxLength={500} value={why} onChangeText={setWhy} />
                    </>
                  ) : null}
                  <Select
                    label="Type"
                    value={type}
                    onChange={setType}
                    options={[
                      { value: 'LEFT', label: 'Left' },
                      { value: 'TRANSFERRED_OUT', label: 'Transferred out' },
                    ]}
                  />
                  <Input label="Reason for leaving" multiline maxLength={500} value={reason} onChangeText={setReason} />
                  <ErrorLine error={save.error} />
                  <Button
                    title="Record leaving"
                    variant="danger"
                    disabled={blocked}
                    loading={save.isPending}
                    onPress={() =>
                      confirm('Record this leaving?', `${c.studentName} can no longer sign in.`, 'Record', () =>
                        save.mutate(undefined, {
                          onSuccess: (r) => {
                            setStudent(null);
                            done(`${r.studentName}: leaving recorded.`);
                          },
                        }),
                      )
                    }
                  />
                </>
              ) : null}
            </>
          ) : null}
        </QueryState>
      ) : null}
    </>
  );
}

function Correct({ done }: { done: (message: string) => void }) {
  const [student, setStudent] = useState<FoundStudent | null>(null);
  const check = useLookup(['leaving-fix', student?.studentId], () => api.checkLeavingCorrection(student!.studentId), !!student);
  const save = useAdminAction((reason: string) => api.correctLeaving(student!.studentId, reason));
  const f = student ? check.data : undefined;
  return (
    <>
      <Muted>A leaving recorded by mistake can be corrected only while there is no later enrolment and no issued transfer certificate.</Muted>
      <StudentPicker scope="LEFT" value={student} onChange={setStudent} />
      {student ? (
        <QueryState loading={check.isPending} error={check.error} onRetry={() => void check.refetch()}>
          {f?.canCorrect ? (
            <>
              <Text variant="label">
                {f.studentName} {f.outcome === 'LEFT' ? 'left' : 'was transferred out'}
                {f.leavingDate ? ` on ${formatFull(f.leavingDate.slice(0, 10))}` : ''}. Correcting it lets them sign in again.
              </Text>
              <ReasonAction
                label="Reason"
                button="Correct this leaving"
                busy={save.isPending}
                error={save.error}
                onRun={(reason) =>
                  save.mutate(reason, {
                    onSuccess: () => {
                      setStudent(null);
                      done(`${f.studentName}: leaving corrected.`);
                    },
                  })
                }
              />
            </>
          ) : (
            f?.blockers.map((b) => <ErrorLine key={b} error={b} />)
          )}
        </QueryState>
      ) : null}
    </>
  );
}

function Leavers() {
  const list = useLookup(['leavers'], api.getLeavers);
  const [year, setYear] = useState('');
  const years = [...new Set((list.data ?? []).map((l) => l.yearName))];
  const shown = (list.data ?? []).filter((l) => !year || l.yearName === year);
  return (
    <>
      <Select label="Year" value={year} onChange={setYear} options={[{ value: '', label: 'All years' }, ...years.map((y) => ({ value: y, label: y }))]} />
      <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={shown.length === 0 ? { title: 'Nobody has been recorded as left', icon: 'log-out' } : null}>
        {shown.map((l) => (
          <ListItem
            key={`${l.studentId}-${l.yearName}`}
            title={l.studentName}
            lines={[`${l.outcome === 'LEFT' ? 'Left' : 'Transferred out'}${l.leavingDate ? ` · ${formatFull(l.leavingDate.slice(0, 10))}` : ''}`, [l.className, l.sectionName, l.yearName].filter(Boolean).join(' '), l.reason]}
          />
        ))}
      </QueryState>
    </>
  );
}

export function AdminLeaving() {
  const [tab, setTab] = useState<'record' | 'correct' | 'list'>('record');
  const [message, setMessage] = useState<string | null>(null);
  return (
    <AppScreen header={<PageHeader back title="Student Leaving" subtitle="Left or transferred out" />}>
      <Segmented
        options={[
          { value: 'record', label: 'Record' },
          { value: 'correct', label: 'Correct' },
          { value: 'list', label: 'Who left' },
        ]}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setMessage(null);
        }}
      />
      {message ? (
        <Text variant="label" color={palette.green}>
          {message}
        </Text>
      ) : null}
      {tab === 'record' ? <Record done={setMessage} /> : tab === 'correct' ? <Correct done={setMessage} /> : <Leavers />}
    </AppScreen>
  );
}
