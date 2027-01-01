import Constants from 'expo-constants';
import { useRouter, type Href } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { useSession } from '../../auth/session';
import { Button } from '../../components/Button';
import { palette } from '../../components/look/theme';
import { AppScreen, MenuRow, Panel } from '../../components/look/ui';
import { PrivacyPolicyLink } from '../../components/PrivacyPolicyLink';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { formatFull } from '../../lib/dates';
import { classLabel, initials } from '../../lib/format';
import { useProfile } from './queries';
import { useChildId } from './source';
import { YearBanner } from './YearBanner';
import { StudentHeader, useTitle } from './ui';

// the server sends relationships in capitals ("FATHER")
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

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

export function StudentProfile() {
  const title = useTitle();
  const router = useRouter();
  const { user, signOut } = useSession();
  const profile = useProfile();
  const child = !!useChildId();
  const p = profile.data;
  const version = Constants.expoConfig?.version ?? '';
  const signOutAsked = () =>
    Alert.alert('Sign out?', 'You will need to sign in again to use the app.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
    ]);

  return (
    <AppScreen header={<StudentHeader title={title('profile')} subtitle="Student" />} onRefresh={() => void profile.refetch()} refreshing={profile.isRefetching}>
      <QueryState loading={profile.isPending} error={profile.error} onRetry={() => void profile.refetch()}>
        {p ? (
          <>
            <Panel style={styles.who}>
              <View style={styles.avatar}>
                <Text variant="title" color={palette.primary}>
                  {initials(p.fullName)}
                </Text>
              </View>
              <Text variant="title" color={palette.ink}>
                {p.fullName}
              </Text>
              <Text variant="small" color={palette.muted}>
                {classLabel(p.className, p.sectionName)}
              </Text>
            </Panel>
            <Panel style={{ gap: 12 }}>
              {child ? <Row label="Student ID" value={p.studentId} /> : null}
              <Row label="Admission no." value={p.admissionNumber} />
              <Row label="Roll no." value={p.rollNumber} />
              {p.guardians.map((g, i) => (
                <Row key={i} label={titleCase(g.relationship)} value={[g.fullName, g.mobileNumber].filter(Boolean).join(' · ')} />
              ))}
              <Row label="Date of birth" value={formatFull(p.dateOfBirth.slice(0, 10))} />
              <Row label="Gender" value={p.genderName} />
              <Row label="Blood group" value={p.bloodGroupName} />
              <Row label="Address" value={p.address} />
              <Row label="School" value={user?.schoolName} />
            </Panel>
          </>
        ) : null}
      </QueryState>
      <YearBanner warningOnly />
      {child ? (
        <Button title="Back to family" icon="users" variant="secondary" onPress={() => router.navigate('/(family)/(tabs)' as Href)} />
      ) : (
        <>
          <MenuRow title="My ID card" subtitle="Front and back" icon="credit-card" color={palette.blue} onPress={() => router.push('/(student)/id-card' as Href)} />
          <Button title="Sign out" icon="log-out" variant="secondary" onPress={signOutAsked} />
        </>
      )}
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
