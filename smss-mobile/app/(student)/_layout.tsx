import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { appFonts } from '../../src/components/look/theme';
import { FontsContext } from '../../src/components/Text';
import { FeatureReady } from '../../src/features/lock/components';

// Tabs live in (tabs). Detail screens (no tab bar) are added here as siblings in later phases.
export default function Layout() {
  return (
    <FontsContext.Provider value={appFonts}>
      <StatusBar style="light" />
      <FeatureReady>
        <Stack screenOptions={{ headerShown: false }} />
      </FeatureReady>
    </FontsContext.Provider>
  );
}
