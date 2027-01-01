import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, Switch, View } from 'react-native';
import { resetPassword } from '../../../api/adminPeople';
import { messageOf } from '../../../api/errors';
import { useSession } from '../../../auth/session';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/Icon';
import { Input } from '../../../components/Input';
import { Text } from '../../../components/Text';
import { openFile } from '../../../lib/attachments';
import { MIN_TOUCH } from '../../../theme/tokens';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { palette } from '../../../components/look/theme';
import { Panel } from '../../../components/look/ui';

export const useSchoolId = () => useSession().user?.schoolId ?? '';

/** The server's "today": every date rule uses it, never the phone's clock. */
export { useSchoolAdminDashboard, useServerToday } from '../queries';

export function Heading({ children }: { children: string }) {
  return (
    <Text variant="heading" weight="bold" color={palette.ink} accessibilityRole="header">
      {children}
    </Text>
  );
}

/** Label and value pairs; an empty value is left out. */
export function Facts({ items }: { items: [string, string | null | undefined][] }) {
  return (
    <Panel style={{ gap: 8 }}>
      {items
        .filter(([, v]) => !!v)
        .map(([label, value]) => (
          <View key={label}>
            <Muted>{label}</Muted>
            <Text variant="body" color={palette.ink} selectable>
              {value}
            </Text>
          </View>
        ))}
    </Panel>
  );
}

export function ListItem({ title, lines, right, onPress }: { title: string; lines: (string | null | undefined | false)[]; right?: string | null; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}>
      <Panel style={styles.item}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="body" weight="bold" color={palette.ink}>
            {title}
          </Text>
          {lines.filter(Boolean).map((l, i) => (
            <Muted key={i}>{l}</Muted>
          ))}
        </View>
        {right ? (
          <Text variant="label" color={palette.primary}>
            {right}
          </Text>
        ) : null}
        {onPress ? <Icon name="chevron-right" size={20} color={palette.muted} /> : null}
      </Panel>
    </Pressable>
  );
}

export function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={styles.toggle}>
      <Text variant="label" style={{ flex: 1 }}>
        {label}
      </Text>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: palette.primary }} accessibilityLabel={label} />
    </View>
  );
}

/** Opens a private file; the reason is shown if it cannot. */
export function OpenFile({ title, path, fileName }: { title: string; path: string; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function open() {
    setBusy(true);
    setError(null);
    try {
      await openFile(path, fileName);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View>
      <LinkButton title={busy ? 'Opening…' : title} disabled={busy} onPress={() => void open()} />
      <ErrorLine error={error} />
    </View>
  );
}

/** A temporary password is shown once, kept only in this component's memory. */
export function Credentials({ loginId, password, note, onDone }: { loginId: string; password: string; note: string; onDone: () => void }) {
  return (
    <Panel style={{ gap: 8 }}>
      <Text variant="label" color={palette.red}>
        Copy these now. The temporary password is shown only once.
      </Text>
      <Muted>Login ID</Muted>
      <Text variant="heading" selectable>
        {loginId}
      </Text>
      <Muted>Temporary password</Muted>
      <Text variant="heading" selectable>
        {password}
      </Text>
      <Muted>{note}</Muted>
      <Button title="Share" icon="share" variant="secondary" onPress={() => void Share.share({ message: `Login ID: ${loginId}\nTemporary password: ${password}` })} />
      <Button title="Done" onPress={onDone} />
    </Panel>
  );
}

export function ResetPassword({ loginId, name, done }: { loginId: string; name: string; done: () => void }) {
  const [reason, setReason] = useState('');
  const reset = useAdminAction(() => resetPassword(loginId, reason.trim()));
  if (reset.data) return <Credentials loginId={reset.data.loginId} password={reset.data.temporaryPassword} note={`No email is sent. Give the password to ${name} yourself.`} onDone={done} />;
  return (
    <Panel style={{ gap: 12 }}>
      <Text variant="body" weight="bold">
        Reset the password of {name}?
      </Text>
      <Muted>The old password stops working at once, every session is signed out, and a new password must be chosen at the next sign-in.</Muted>
      <Input label="Reason" hint="Kept in the audit log" multiline maxLength={500} value={reason} onChangeText={setReason} />
      <ErrorLine error={reset.error} />
      <Button title="Reset password" variant="danger" disabled={!reason.trim()} loading={reset.isPending} onPress={() => reset.mutate(undefined)} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

/** A query for a picker: the key stays under ['admin'] so a write refreshes it. */
export function useLookup<T>(key: (string | number | null | undefined)[], run: () => Promise<T>, enabled = true) {
  return useQuery({ queryKey: ['admin', ...key], queryFn: run, enabled });
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TOUCH },
});
