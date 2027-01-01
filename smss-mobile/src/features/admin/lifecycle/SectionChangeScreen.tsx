import { useState } from 'react';
import * as api from '../../../api/adminLifecycle';
import type { FoundStudent } from '../../../api/adminLifecycle';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { Facts, Heading, ListItem, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { adminColors } from '../theme';
import { AdminScreen, confirm, PageHeader } from '../ui';
import { StudentPicker } from './parts';
import { longEnough } from './rules';

export function AdminSectionChange() {
  const today = useSchoolAdminDashboard().data?.today;
  const [student, setStudent] = useState<FoundStudent | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [roll, setRoll] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const check = useLookup(['section-check', student?.studentId], () => api.checkSection(student!.studentId), !!student);
  const history = useLookup(['section-history', student?.studentId], () => api.getSectionHistory(student!.studentId), !!student);
  const save = useAdminAction(() =>
    api.changeSection({ studentId: student!.studentId, toSectionId: target!, effectiveDate: date ?? undefined, reason: reason.trim(), rollNumber: roll.trim() || undefined, confirm: true }),
  );
  const c = student ? check.data : undefined;
  const picked = c?.targets.find((t) => t.sectionId === target);

  return (
    <AdminScreen header={<PageHeader back title="Change Section" subtitle="Same class, this year" />}>
      <Muted>The class, the fees and the past attendance and marks do not change.</Muted>
      <StudentPicker
        scope="LIVE"
        value={student}
        onChange={(s) => {
          setStudent(s);
          setTarget(null);
          setRoll('');
          setReason('');
          setMessage(null);
          save.reset();
        }}
      />
      {message ? (
        <Text variant="label" color={adminColors.green}>
          {message}
        </Text>
      ) : null}
      {student ? (
        <QueryState loading={check.isPending} error={check.error} onRetry={() => void check.refetch()}>
          {c ? (
            <>
              <Facts
                items={[
                  ['Class', `${c.className} · ${c.yearName}`],
                  ['Current section', `${c.currentSectionName} · roll ${c.currentRoll ?? '-'}`],
                ]}
              />
              {c.blockers.map((b) => (
                <ErrorLine key={b} error={b} />
              ))}
              {c.canChange ? (
                <>
                  <Select
                    label="New section"
                    value={target}
                    onChange={setTarget}
                    emptyText="No other section is available."
                    options={c.targets.map((t) => ({ value: t.sectionId, label: `${t.sectionName} · ${t.enrolled}${t.maxStrength ? ` of ${t.maxStrength}` : ''}${t.isFull ? ' (full)' : ''}` }))}
                  />
                  <Input label="Roll number (optional)" maxLength={30} placeholder={picked ? `Next free: ${picked.nextRoll}` : ''} value={roll} onChangeText={setRoll} />
                  {today ? <DateField label="Effective date (today if not chosen)" value={date} initial={today} onChange={setDate} /> : null}
                  <Input label="Reason" hint="At least 10 characters" multiline maxLength={500} value={reason} onChangeText={setReason} />
                  <ErrorLine error={save.error} />
                  <Button
                    title="Change section"
                    disabled={!picked || !longEnough(reason)}
                    loading={save.isPending}
                    onPress={() =>
                      confirm('Change the section?', `${c.studentName} moves to section ${picked!.sectionName}.`, 'Change', () =>
                        save.mutate(undefined, {
                          onSuccess: (r) => {
                            setMessage(`${r.studentName} moved from ${r.fromSection} to ${r.toSection}.`);
                            setTarget(null);
                            setRoll('');
                            setReason('');
                          },
                        }),
                      )
                    }
                  />
                </>
              ) : null}
              {history.data?.length ? <Heading>History</Heading> : null}
              {(history.data ?? []).map((h) => (
                <ListItem key={h.changeId} title={`${h.fromSection} → ${h.toSection}`} lines={[formatFull(h.effectiveDate.slice(0, 10)), h.reason, h.changedBy]} />
              ))}
            </>
          ) : null}
        </QueryState>
      ) : null}
    </AdminScreen>
  );
}
