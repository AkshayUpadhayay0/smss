import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Alert, StyleSheet, View } from 'react-native';
import { getMyEmployee } from '../../api/teacher';
import { useSession } from '../../auth/session';
import { Button } from '../../components/Button';
import { palette } from '../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../components/look/ui';
import { PrivacyPolicyLink } from '../../components/PrivacyPolicyLink';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { initials } from '../../lib/format';

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="small" color={palette.muted}>
        {label}
      </Text>
      <Text variant="body" weight="semibold" color={palette.ink} style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

export function AdmissionProfile() {
  const { user, signOut } = useSession();
  const employee = useQuery({ queryKey: ['admin', 'me'], queryFn: getMyEmployee });
  const e = employee.data;
  const version = Constants.expoConfig?.version ?? '';
  const name = e?.fullName ?? user?.displayName ?? '';
  const signOutAsked = () =>
    Alert.alert('Sign out?', 'You will need to sign in again to use the app.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <AppScreen header={<PageHeader back title="My profile" subtitle="Account" />} onRefresh={() => void employee.refetch()} refreshing={employee.isRefetching}>
      <Panel style={styles.who}>
        <View style={styles.avatar}>
          <Text variant="title" color={palette.primary}>
            {initials(name)}
          </Text>
        </View>
        <Text variant="title" color={palette.ink}>
          {name}
        </Text>
        <Text variant="small" color={palette.muted}>
          Admission Staff
        </Text>
      </Panel>
      {/* signing out never depends on the record loading */}
      <QueryState loading={employee.isPending} error={employee.error} onRetry={() => void employee.refetch()} skeletons={1}>
        <Panel style={{ gap: 12 }}>
          <Row label="School" value={user?.schoolName} />
          <Row label="Employee ID" value={e?.employeeId} />
          <Row label="Mobile" value={e?.mobileNumber} />
          <Row label="Email" value={e?.email} />
        </Panel>
      </QueryState>
      <Button title="Sign out" icon="log-out" variant="secondary" onPress={signOutAsked} />
      <PrivacyPolicyLink />
      {version ? (
        <Text variant="small" style={styles.version}>
          SMSS app version {version}
        </Text>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  who: { alignItems: 'center', gap: 4 },
  avatar: { width: 72, height: 72, borderRadius: 24, backgroundColor: palette.tint, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  value: { flex: 1, textAlign: 'right' },
  version: { textAlign: 'center' },
});
