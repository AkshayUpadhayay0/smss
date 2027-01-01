import { useRouter, type Href } from 'expo-router';
import { Alert } from 'react-native';
import { useSession } from '../../auth/session';
import { Button } from '../../components/Button';
import { palette } from '../../components/look/theme';
import { AppScreen, MenuRow, PageHeader, Panel } from '../../components/look/ui';
import { PrivacyPolicyLink } from '../../components/PrivacyPolicyLink';
import { Text } from '../../components/Text';
import { pagePath } from '../student/source';
import { SectionTitle } from '../student/ui';
import { useChildren } from './queries';
import { classLabel } from './rules';

/** The parent's account: who they are (name, login id, school), their children, change password, sign out. */
export function FamilyAccount() {
  const { user, signOut } = useSession();
  const router = useRouter();
  const children = useChildren().data?.children ?? [];
  const signOutAsked = () =>
    Alert.alert('Sign out?', 'You will need to sign in again to use the app.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);
  return (
    <AppScreen header={<PageHeader title="Account" subtitle="Guardian" />}>
      <Panel style={{ gap: 4 }}>
        <Text variant="heading" weight="bold" color={palette.ink}>
          {user?.displayName ?? '—'}
        </Text>
        <Text variant="small" color={palette.muted}>
          Your login ID: {user?.orgUserId ?? '—'}
        </Text>
        <Text variant="small" color={palette.muted}>
          {user?.schoolName ?? ''}
        </Text>
      </Panel>
      {children.length ? <SectionTitle>Your children</SectionTitle> : null}
      {children.map((c) => (
        <MenuRow key={c.studentId} title={c.fullName} subtitle={`${c.studentId} · ${classLabel(c)}`} icon="user" color={palette.violet} onPress={() => router.push(pagePath({ studentId: c.studentId }, 'home') as Href)} />
      ))}
      <MenuRow title="Change password" subtitle="For this account" icon="lock" color={palette.blue} onPress={() => router.push('/(family)/change-password' as Href)} />
      <Button title="Sign out" icon="log-out" variant="secondary" onPress={signOutAsked} />
      <PrivacyPolicyLink />
    </AppScreen>
  );
}
