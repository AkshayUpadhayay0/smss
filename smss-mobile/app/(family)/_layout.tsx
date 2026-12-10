import { Stack } from 'expo-router';
import { FeatureReady } from '../../src/features/lock/components';

// The parent app. Reachable only while the root layout's guard says the role is GUARDIAN (fail closed). Tabs live in (tabs); a child's dashboard and change-password have no tab bar.
export default function Layout() {
  return (
    <FeatureReady>
      <Stack screenOptions={{ headerShown: false }} />
    </FeatureReady>
  );
}
