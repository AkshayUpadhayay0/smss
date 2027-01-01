import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { appFonts } from '../../src/components/look/theme';
import { FontsContext } from '../../src/components/Text';
import { FeatureReady } from '../../src/features/lock/components';
import { SourceContext } from '../../src/features/student/source';

const FAMILY = { studentId: null };

// The parent app. Reachable only while the root layout's guard says the role is GUARDIAN (fail closed). Tabs live in (tabs); child/[studentId] has its own.
export default function Layout() {
  return (
    <FontsContext.Provider value={appFonts}>
      <StatusBar style="light" />
      <SourceContext.Provider value={FAMILY}>
        <FeatureReady>
          <Stack screenOptions={{ headerShown: false }} />
        </FeatureReady>
      </SourceContext.Provider>
    </FontsContext.Provider>
  );
}
