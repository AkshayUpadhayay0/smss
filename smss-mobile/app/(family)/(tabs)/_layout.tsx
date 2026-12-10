import { Tabs } from 'expo-router';
import { tabIcon, tabScreenOptions } from '../../../src/components/TabBar';
import { useIsOpen } from '../../../src/features/lock/queries';
import { FAMILY_TABS, tabHref } from '../../../src/features/lock/rules';
import { useUnread } from '../../../src/features/family/queries';
import { unreadBadge } from '../../../src/features/family/rules';

export default function TabsLayout() {
  const open = useIsOpen();
  const unread = useUnread();
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Family', tabBarIcon: tabIcon('users') }} />
      <Tabs.Screen name="notices" options={{ title: 'Notices', tabBarIcon: tabIcon('bell'), tabBarBadge: unreadBadge(unread.data), ...tabHref(open, FAMILY_TABS.notices) }} />
      <Tabs.Screen name="calendar" options={{ title: 'Calendar', tabBarIcon: tabIcon('calendar'), ...tabHref(open, FAMILY_TABS.calendar) }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: tabIcon('user') }} />
    </Tabs>
  );
}
