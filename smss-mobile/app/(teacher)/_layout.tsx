import { Stack } from 'expo-router';
import { FeatureReady } from '../../src/features/lock/components';

// Tabs live in (tabs). Detail screens (no tab bar) are added here as siblings in later phases.
export default function Layout() {
  return (
    <FeatureReady>
      <Stack screenOptions={{ headerShown: false }} />
    </FeatureReady>
  );
}
