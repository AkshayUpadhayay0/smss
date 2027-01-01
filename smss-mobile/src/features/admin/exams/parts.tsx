import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { messageOf } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { openFile } from '../../../lib/attachments';
import { ErrorLine, LinkButton } from '../daily/parts';
import { Panel } from '../../../components/look/ui';

/**
 * A query that seeds a form. It sits outside ['admin'] and never refetches by itself: a silent refetch under unsaved input would move the version a save is
 * checked against. A write puts the server's answer in with `set`.
 */
export function useSeed<T>(key: (string | number)[], run: () => Promise<T>, enabled = true) {
  const client = useQueryClient();
  const queryKey = ['exam-form', ...key];
  const q = useQuery({ queryKey, queryFn: run, enabled, staleTime: Infinity, gcTime: 0, refetchOnReconnect: false, refetchOnWindowFocus: false });
  return { ...q, set: (value: T) => client.setQueryData(queryKey, value) };
}

/** A private PDF or spreadsheet: downloaded with the sign-in and handed to the share sheet. */
export function FileLink({ title, path, fileName }: { title: string; path: string; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function open() {
    setBusy(true);
    setError(null);
    try {
      await openFile(path, fileName.replace(/[\\/:*?"<>| ]+/g, '-'));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <LinkButton title={busy ? 'Preparing…' : title} disabled={busy} onPress={() => void open()} />
      <ErrorLine error={error} />
    </>
  );
}

/** "Unlock" and "Reopen" are kept in the audit trail, so they ask why. */
export function ReasonPanel({ label, button, busy, onRun, onCancel }: { label: string; button: string; busy: boolean; onRun: (reason: string) => void; onCancel: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <Panel style={{ gap: 8 }}>
      <Input label={label} hint="Kept in the audit trail" maxLength={300} multiline value={reason} onChangeText={setReason} />
      <Button title={button} disabled={reason.trim().length < 3} loading={busy} onPress={() => onRun(reason.trim())} />
      <Button title="Cancel" variant="ghost" onPress={onCancel} />
    </Panel>
  );
}
