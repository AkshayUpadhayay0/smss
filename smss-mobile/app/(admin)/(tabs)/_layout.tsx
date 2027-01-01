import { Tabs } from 'expo-router';
import { tabIcon, tabScreenOptions } from '../../../src/components/TabBar';
import { appFonts } from '../../../src/components/look/theme';
import { useIsAdmissionStaff } from '../../../src/features/admission/access';
import { useIsOpen } from '../../../src/features/lock/queries';
import { ADMIN_TABS, tabHref } from '../../../src/features/lock/rules';

export default function AdminTabs() {
  const open = useIsOpen();
  const staff = useIsAdmissionStaff();
  // Admission Staff: Home, Admissions, Students, Staff, More. The School Admin: Home, Students, Fees, Staff.
  const only = (theirs: boolean) => (theirs ? {} : { href: null });
  return (
    <Tabs screenOptions={{ ...tabScreenOptions, tabBarLabelStyle: { fontFamily: appFonts.semibold, fontSize: 11 } }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="applications" options={{ title: 'Admissions', tabBarIcon: tabIcon('user-plus'), ...(staff ? tabHref(open, ADMIN_TABS.students) : { href: null }) }} />
      <Tabs.Screen name="students" options={{ title: 'Students', tabBarIcon: tabIcon('users'), ...tabHref(open, ADMIN_TABS.students) }} />
      <Tabs.Screen name="fees" options={{ title: 'Fees', tabBarIcon: tabIcon('credit-card'), ...(staff ? { href: null } : tabHref(open, ADMIN_TABS.fees)) }} />
      <Tabs.Screen name="staff" options={{ title: 'Staff', tabBarIcon: tabIcon('user'), ...tabHref(open, ADMIN_TABS.staff) }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: tabIcon('grid'), ...only(staff) }} />
    </Tabs>
  );
}
