import { Tabs } from 'expo-router';
import { tabIcon, tabScreenOptions } from '../../../src/components/TabBar';
import { adminFonts } from '../../../src/features/admin/theme';
import { useIsOpen } from '../../../src/features/lock/queries';
import { ADMIN_TABS, tabHref } from '../../../src/features/lock/rules';

export default function AdminTabs() {
  const open = useIsOpen();
  return (
    <Tabs screenOptions={{ ...tabScreenOptions, tabBarLabelStyle: { fontFamily: adminFonts.semibold, fontSize: 11 } }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="students" options={{ title: 'Students', tabBarIcon: tabIcon('users'), ...tabHref(open, ADMIN_TABS.students) }} />
      <Tabs.Screen name="fees" options={{ title: 'Fees', tabBarIcon: tabIcon('credit-card'), ...tabHref(open, ADMIN_TABS.fees) }} />
      <Tabs.Screen name="staff" options={{ title: 'Staff', tabBarIcon: tabIcon('user'), ...tabHref(open, ADMIN_TABS.staff) }} />
    </Tabs>
  );
}
