import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminLifecycle';
import type { Certificate, FoundStudent } from '../../../api/adminLifecycle';
import { messageOf } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { openFile } from '../../../lib/attachments';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { adminColors } from '../theme';
import { AdminScreen, confirm, PageHeader, Panel } from '../ui';
import { ReasonAction, StudentPicker } from './parts';
import { longEnough } from './rules';

const EXTRAS = [
  ['nationality', 'Nationality'],
  ['religion', 'Religion'],
  ['category', 'Category'],
  ['promotedToClass', 'Promoted to class'],
  ['workingDays', 'Total working days'],
  ['daysPresent', 'Days present'],
  ['feeConcession', 'Fee concession availed'],
  ['boardConduct', 'General conduct (board wording)'],
] as const;

function Issue({ done }: { done: (c: Certificate) => void }) {
  const today = useSchoolAdminDashboard().data?.today;
  const [student, setStudent] = useState<FoundStudent | null>(null);
  const [override, setOverride] = useState(false);
  const [why, setWhy] = useState('');
  const [conduct, setConduct] = useState<string | null>(null);
  const [remarks, setRemarks] = useState('');
  const [more, setMore] = useState(false);
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [applied, setApplied] = useState<string | null>(null);
  const check = useLookup(['tc-check', student?.studentId], () => api.checkCertificate(student!.studentId), !!student);
  const c = student ? check.data : undefined;
  const conductText = conduct ?? c?.suggestedConduct ?? '';

  const save = useAdminAction(() => {
    const text = (k: string) => extra[k]?.trim() || undefined;
    const count = (k: string) => (text(k) && /^\d+$/.test(text(k)!) ? Number(text(k)) : undefined);
    return api.issueCertificate({
      studentId: student!.studentId,
      conduct: conductText.trim() || undefined,
      remarks: remarks.trim() || undefined,
      confirm: true,
      ...(c?.requiresOverride ? { overrideDues: true, overrideReason: why.trim() } : {}),
      nationality: text('nationality'),
      religion: text('religion'),
      category: text('category'),
      promotedToClass: text('promotedToClass'),
      workingDays: count('workingDays'),
      daysPresent: count('daysPresent'),
      feeConcession: text('feeConcession'),
      boardConduct: text('boardConduct'),
      qualifiedForPromotion: extra.qualified ? extra.qualified === 'yes' : undefined,
      applicationDate: applied ?? undefined,
    });
  });
  const blocked = !!c?.requiresOverride && (!override || !longEnough(why));

  return (
    <>
      <Muted>Only for a student whose leaving has been recorded (left, transferred out or passed out).</Muted>
      <StudentPicker
        scope="LEFT"
        value={student}
        onChange={(s) => {
          setStudent(s);
          setOverride(false);
          setWhy('');
          setConduct(null);
          setRemarks('');
          setExtra({});
          setApplied(null);
          save.reset();
        }}
      />
      {student ? (
        <QueryState loading={check.isPending} error={check.error} onRetry={() => void check.refetch()}>
          {c ? (
            <>
              <Panel style={{ gap: 6 }}>
                <Muted>{[c.className, c.sectionName, c.yearName, c.outcome ?? 'no leaving recorded'].filter(Boolean).join(' · ')}</Muted>
                {c.blockers.map((b) => (
                  <ErrorLine key={b} error={b} />
                ))}
                {c.requiresOverride ? <Text variant="label">Unpaid dues: {inr(c.outstanding)}. The certificate only says “Fee dues: Not cleared”.</Text> : null}
              </Panel>
              {c.canIssue ? (
                <>
                  {c.requiresOverride ? (
                    <>
                      <Toggle label="Issue anyway" value={override} onChange={setOverride} />
                      <Input label="Reason (at least 10 characters, not printed)" multiline maxLength={500} value={why} onChangeText={setWhy} />
                    </>
                  ) : null}
                  <Input label="Conduct" maxLength={100} value={conductText} onChangeText={setConduct} />
                  <Input label="Remarks (optional)" multiline maxLength={500} value={remarks} onChangeText={setRemarks} />
                  <LinkButton title={more ? 'Hide board details' : 'More details for a board certificate'} onPress={() => setMore(!more)} />
                  {more ? (
                    <>
                      {EXTRAS.map(([key, label]) => (
                        <Input key={key} label={label} maxLength={200} keyboardType={key === 'workingDays' || key === 'daysPresent' ? 'number-pad' : 'default'} value={extra[key] ?? ''} onChangeText={(v) => setExtra({ ...extra, [key]: v })} />
                      ))}
                      <Select
                        label="Qualified for promotion?"
                        value={extra.qualified ?? ''}
                        onChange={(v) => setExtra({ ...extra, qualified: v })}
                        options={[
                          { value: '', label: 'Not stated' },
                          { value: 'yes', label: 'Yes' },
                          { value: 'no', label: 'No' },
                        ]}
                      />
                      {today ? <DateField label="Date of application" value={applied} initial={today} max={today} onChange={setApplied} /> : null}
                    </>
                  ) : null}
                  <ErrorLine error={save.error} />
                  <Button
                    title="Issue certificate"
                    disabled={blocked}
                    loading={save.isPending}
                    onPress={() =>
                      confirm('Issue this certificate?', c.studentName, 'Issue', () =>
                        save.mutate(undefined, {
                          onSuccess: (issued) => {
                            setStudent(null);
                            done(issued);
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

function Row({ c }: { c: Certificate }) {
  const [error, setError] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);
  const drop = useAdminAction((reason: string) => api.voidCertificate(c.certificateId, reason));
  async function open(duplicate: boolean) {
    setError(null);
    try {
      await openFile(duplicate ? api.duplicatePath(c.certificateId) : api.certificatePath(c.certificateId), `TC-${c.certificateNumber}.pdf`, duplicate ? 'POST' : undefined);
    } catch (e) {
      setError(messageOf(e));
    }
  }
  return (
    <Panel style={{ gap: 4 }}>
      <Text variant="body" weight="bold" color={adminColors.ink}>
        {c.studentName}
      </Text>
      <Muted>
        {c.certificateNumber} · {formatFull(c.issuedAt.slice(0, 10))} · {c.status === 'VOID' ? `Void: ${c.voidReason ?? ''}` : 'Issued'}
        {c.duplicates ? ` · ${c.duplicates} duplicate(s)` : ''}
      </Muted>
      {c.status === 'ISSUED' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
          <LinkButton title="Open PDF" onPress={() => void open(false)} />
          <LinkButton title="Duplicate copy" onPress={() => confirm('Print a duplicate?', 'It is marked as a duplicate and recorded.', 'Duplicate', () => void open(true))} />
          <LinkButton title={voiding ? 'Keep it' : 'Void'} color={adminColors.red} onPress={() => setVoiding(!voiding)} />
        </View>
      ) : null}
      {voiding && c.status === 'ISSUED' ? <ReasonAction label="Reason for voiding" button="Void this certificate" busy={drop.isPending} error={drop.error} onRun={(r) => drop.mutate(r)} /> : null}
      <ErrorLine error={error} />
    </Panel>
  );
}

export function AdminCertificates() {
  const [tab, setTab] = useState<'issue' | 'list'>('issue');
  const [message, setMessage] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const list = useLookup(['certificates', status], () => api.getCertificates(status || undefined), tab === 'list');
  return (
    <AdminScreen header={<PageHeader back title="Transfer Certificates" subtitle="Issue, print and void" />}>
      <Segmented
        options={[
          { value: 'issue', label: 'Issue' },
          { value: 'list', label: 'Issued' },
        ]}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setMessage(null);
        }}
      />
      {message ? (
        <Text variant="label" color={adminColors.green}>
          {message}
        </Text>
      ) : null}
      {tab === 'issue' ? (
        <Issue
          done={(c) => {
            setMessage(`Certificate ${c.certificateNumber} issued. Open its PDF below.`);
            setStatus('');
            setTab('list');
          }}
        />
      ) : (
        <>
          <Select
            label="Show"
            value={status}
            onChange={setStatus}
            options={[
              { value: '', label: 'All' },
              { value: 'ISSUED', label: 'Issued' },
              { value: 'VOID', label: 'Void' },
            ]}
          />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No certificates yet', icon: 'file-text' } : null}>
            {(list.data ?? []).map((c) => (
              <Row key={c.certificateId} c={c} />
            ))}
          </QueryState>
        </>
      )}
    </AdminScreen>
  );
}
