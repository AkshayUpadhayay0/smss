import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FontsContext } from '../../src/components/Text';
import { adminFonts } from '../../src/features/admin/theme';
import { FeatureReady } from '../../src/features/lock/components';

// The School Admin app: the four tabs, with the screens that open over them as siblings. Its own font, and light status-bar text over the gradient header.
export default function Layout() {
  return (
    <FontsContext.Provider value={adminFonts}>
      <StatusBar style="light" />
      <FeatureReady>
        <Stack screenOptions={{ headerShown: false }} />
      </FeatureReady>
    </FontsContext.Provider>
  );
}
