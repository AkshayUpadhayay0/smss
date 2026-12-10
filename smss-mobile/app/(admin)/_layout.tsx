import { Stack } from 'expo-router';
import { FeatureReady } from '../../src/features/lock/components';

// The School Admin app is one screen for now (the dashboard). Detail screens are added here as siblings later.
export default function Layout() {
  return (
    <FeatureReady>
      <Stack screenOptions={{ headerShown: false }} />
    </FeatureReady>
  );
}
