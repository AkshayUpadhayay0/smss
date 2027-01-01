import { useState } from 'react';
import { findStudents, type FoundStudent, type SearchScope } from '../../../api/adminLifecycle';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { ErrorLine, LinkButton, Muted } from '../daily/parts';
import { ListItem, useLookup } from '../people/parts';
import { Panel } from '../../../components/look/ui';
import { longEnough } from './rules';

/** Search by name, id or admission number; the chosen student is shown with a Change link. */
export function StudentPicker({ scope, yearId, value, onChange }: { scope: SearchScope; yearId?: number; value: FoundStudent | null; onChange: (s: FoundStudent | null) => void }) {
  const [q, setQ] = useState('');
  const term = q.trim();
  const list = useLookup(['find-students', scope, yearId, term], () => findStudents(term, scope, yearId), !value && term.length >= 2);
  if (value) {
    return (
      <Panel style={{ gap: 4 }}>
        <Muted>Student</Muted>
        <ListItem title={value.name} lines={[value.label]} />
        <LinkButton
          title="Change student"
          onPress={() => {
            setQ('');
            onChange(null);
          }}
        />
      </Panel>
    );
  }
  return (
    <>
      <Input label="Student" placeholder="Name, student id or admission number" value={q} onChangeText={setQ} />
      <ErrorLine error={list.error} />
      {term.length >= 2 && list.data?.length === 0 ? <Muted>No students found.</Muted> : null}
      {term.length >= 2 ? (list.data ?? []).map((s) => <ListItem key={s.studentId} title={s.name} lines={[s.label]} onPress={() => onChange(s)} />) : null}
    </>
  );
}

/** A reason of at least 10 characters, then the action. */
export function ReasonAction({ label, button, busy, error, onRun }: { label: string; button: string; busy: boolean; error: unknown; onRun: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  return (
    <>
      <Input label={label} hint="At least 10 characters" multiline maxLength={500} value={reason} onChangeText={setReason} />
      <ErrorLine error={error} />
      <Button title={button} disabled={!longEnough(reason)} loading={busy} onPress={() => onRun(reason.trim())} />
    </>
  );
}
