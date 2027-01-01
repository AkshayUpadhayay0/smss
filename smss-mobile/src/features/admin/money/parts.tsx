import { useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { Text } from '../../../components/Text';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { palette } from '../../../components/look/theme';
import { Panel } from '../../../components/look/ui';

/** True when a write may or may not have happened: the request left, but no answer came back. */
export const unsure = (e: unknown) => e instanceof ApiError && (e.kind === 'network' || e.kind === 'server');

export function UnsureNote({ what }: { what: string }) {
  return (
    <Text variant="label" color={palette.red} accessibilityRole="alert">
      The connection failed, so it may or may not have been saved. Check {what} before trying again.
    </Text>
  );
}

/** A small "label: amount" line. */
export function Line({ label, value, strong, color }: { label: string; value: string; strong?: boolean; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Muted>{label}</Muted>
      <Text variant={strong ? 'body' : 'small'} weight={strong ? 'bold' : 'medium'} color={color ?? palette.ink}>
        {value}
      </Text>
    </View>
  );
}

/** "Void": always with a reason, shown only when asked for. */
export function VoidAction({ title = 'Void', what, run }: { title?: string; what: string; run: (reason: string) => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const act = useAdminAction(() => run(reason.trim()));
  if (!open) return <LinkButton title={title} color={palette.red} onPress={() => setOpen(true)} />;
  return (
    <Panel style={{ gap: 8, alignSelf: 'stretch' }}>
      <Muted>{what} will be cancelled. The record is kept.</Muted>
      <Input label="Reason" multiline maxLength={500} value={reason} onChangeText={setReason} />
      <ErrorLine error={act.error} />
      <Button title={`${title} now`} variant="danger" disabled={!reason.trim()} loading={act.isPending} onPress={() => act.mutate(undefined, { onSuccess: () => setOpen(false) })} />
      <Button title="Keep it" variant="ghost" onPress={() => setOpen(false)} />
    </Panel>
  );
}

export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  if (total <= size) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <LinkButton title="‹ Previous" disabled={page === 1} onPress={() => onPage(page - 1)} />
      <Muted>
        Page {page} of {Math.ceil(total / size)}
      </Muted>
      <LinkButton title="Next ›" disabled={page * size >= total} onPress={() => onPage(page + 1)} />
    </View>
  );
}
