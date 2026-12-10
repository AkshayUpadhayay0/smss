import { Stack } from 'expo-router';
import { FeatureReady } from '../../src/features/lock/components';

// Driver app: Home (index), then the one-time setup screens (disclosure, permissions, battery). Reachability is decided by the root layout's guards.
export default function Layout() {
  return (
    <FeatureReady>
      <Stack screenOptions={{ headerShown: false }} />
    </FeatureReady>
  );
}
