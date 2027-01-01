import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { messageOf } from '../../api/errors';
import { useSession } from '../../auth/session';
import { Button } from '../../components/Button';
import { Input } from '../../components/Input';
import { AppScreen, PageHeader, Panel } from '../../components/look/ui';
import { Text } from '../../components/Text';
import { palette } from '../../components/look/theme';
import { passwordProblem } from './rules';

/** A signed-in parent changing their own password (the first-login screen under (auth) is for temporary passwords only). */
export function FamilyChangePassword() {
  const { changePassword } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    if (busy) return;
    const problem = passwordProblem(current, next, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      setDone(true);
      setCurrent('');
      setNext('');
      setConfirm('');
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }

  return (
    <AppScreen header={<PageHeader back title="Change password" />}>
      <Panel style={styles.card}>
        <Input label="Current password" value={current} onChangeText={setCurrent} password autoCapitalize="none" autoCorrect={false} textContentType="password" editable={!busy} />
        <Input label="New password" value={next} onChangeText={setNext} password autoCapitalize="none" autoCorrect={false} textContentType="newPassword" editable={!busy} />
        <Input label="Confirm new password" value={confirm} onChangeText={setConfirm} password autoCapitalize="none" autoCorrect={false} textContentType="newPassword" returnKeyType="go" onSubmitEditing={submit} editable={!busy} />
        {error ? <Text variant="small" color={palette.red} accessibilityLiveRegion="polite" accessibilityRole="alert">{error}</Text> : null}
        {done ? <Text variant="small" color={palette.green} accessibilityLiveRegion="polite">Your password has been changed.</Text> : null}
        <Button title="Update password" icon="lock" onPress={submit} loading={busy} />
      </Panel>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
});
