import Constants from 'expo-constants';
import { Alert, StyleSheet, View } from 'react-native';
import { useSession } from '../../auth/session';
import { Button } from '../../components/Button';
import { palette } from '../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../components/look/ui';
import { PrivacyPolicyLink } from '../../components/PrivacyPolicyLink';
import { Text } from '../../components/Text';
import { initials } from '../../lib/format';
import { SIGN_OUT_ON_DUTY_WARNING } from './copy';
import { endDuty } from './duty';
import { signOutEndsDuty } from './dutyView';
import { useDriverMe, useServiceRunning } from './queries';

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

export function DriverProfile() {
  const { user, signOut } = useSession();
  const me = useDriverMe();
  const running = useServiceRunning();
  const vehicle = me.data?.vehicle;
  const name = me.data?.fullName ?? user?.displayName ?? '';
  const version = Constants.expoConfig?.version ?? '';

  // Signing out ends an open duty, so a signed-out phone never keeps sharing. It never depends on the profile loading.
  function signOutAsked() {
    const endsDuty = signOutEndsDuty(!!me.data?.duty.onDuty, !!running.data);
    Alert.alert('Sign out?', endsDuty ? SIGN_OUT_ON_DUTY_WARNING : 'You will need to sign in again to use the app.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: endsDuty ? 'End duty and sign out' : 'Sign out',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await endDuty();
            } catch {
              // ending duty is best effort: the driver can always sign out
            }
            await signOut();
          })();
        },
      },
    ]);
  }

  return (
    <AppScreen header={<PageHeader title="My profile" subtitle="Account" back />} onRefresh={() => void me.refetch()} refreshing={false}>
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
          Driver
        </Text>
      </Panel>
      <Panel style={{ gap: 12 }}>
        <Row label="School" value={user?.schoolName} />
        <Row label="Vehicle" value={vehicle ? `${vehicle.vehicleLabel} · ${vehicle.vehiclePlate}` : null} />
      </Panel>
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
