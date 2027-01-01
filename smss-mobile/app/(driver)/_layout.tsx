import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { appFonts } from '../../src/components/look/theme';
import { FontsContext } from '../../src/components/Text';
import { FeatureReady } from '../../src/features/lock/components';

// Driver app: Home (index), Profile, then the one-time setup screens (disclosure, permissions, battery). Reachability is decided by the root layout's guards.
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
