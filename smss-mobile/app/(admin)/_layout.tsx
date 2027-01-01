import { Redirect, Stack, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FontsContext } from '../../src/components/Text';
import { appFonts } from '../../src/components/look/theme';
import { admissionMayOpen, useIsAdmissionStaff } from '../../src/features/admission/access';
import { FeatureReady } from '../../src/features/lock/components';

// The School Admin app (Admission Staff use part of it): the tabs, with the screens that open over them as siblings. Its own font, and light status-bar text over the gradient header.
export default function Layout() {
  const staff = useIsAdmissionStaff();
  return (
    <FontsContext.Provider value={appFonts}>
      <StatusBar style="light" />
      <FeatureReady>
        <Stack
          screenOptions={{ headerShown: false }}
          screenLayout={({ route, children }) => (staff && !admissionMayOpen(route.name) ? <Redirect href={'/(admin)' as Href} /> : <>{children}</>)}
        />
      </FeatureReady>
    </FontsContext.Provider>
  );
}
