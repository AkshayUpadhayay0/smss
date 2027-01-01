import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { Button } from '../../components/Button';
import { palette } from '../../components/look/theme';
import { AppScreen, Panel } from '../../components/look/ui';
import { PrivacyPolicyLink } from '../../components/PrivacyPolicyLink';
import { Text } from '../../components/Text';
import { spacing } from '../../theme/tokens';
import { DISCLOSURE_TEXT } from './copy';
import { dutyStore } from './nativeStore';
import { skipSetupThisRun } from './setupState';
import { driverKeys } from './queries';
import { SetupHeader } from './ui';

/**
 * The prominent disclosure. Shown BEFORE any permission prompt (Google Play requirement): nothing on this screen or before it asks Android for anything.
 * Accept records the acceptance and opens the permission steps; Not now returns to Home, where duty cannot start until this is done.
 */
export function DisclosureScreen() {
  const router = useRouter();
  const qc = useQueryClient();

  async function onContinue() {
    await dutyStore.acceptDisclosure();
    await qc.invalidateQueries({ queryKey: driverKeys.disclosure });
    router.replace('/(driver)/permissions' as Href);
  }

  function onNotNow() {
    skipSetupThisRun();
    router.replace('/(driver)' as Href);
  }

  return (
    <AppScreen header={<SetupHeader icon="map-pin" title="Before you share your location" />}>
      <Panel>
        <Text variant="body" color={palette.ink} accessibilityRole="text">
          {DISCLOSURE_TEXT}
        </Text>
      </Panel>
      <Text variant="small">The next screens ask Android for permission, one at a time. Nothing is shared until you start duty.</Text>
      <PrivacyPolicyLink />
      <View style={{ gap: spacing.md }}>
        <Button title="Accept" icon="check" onPress={() => void onContinue()} />
        <Button title="Not now" variant="secondary" onPress={onNotNow} />
      </View>
    </AppScreen>
  );
}
