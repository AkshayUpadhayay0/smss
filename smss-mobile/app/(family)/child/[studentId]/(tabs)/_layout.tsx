import { Tabs } from 'expo-router';
import { tabIcon, tabScreenOptions } from '../../../../../src/components/TabBar';
import { useIsOpen } from '../../../../../src/features/lock/queries';
import { CHILD_BOTTOM_TABS, tabHref } from '../../../../../src/features/lock/rules';

export default function ChildTabs() {
  const open = useIsOpen();
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="timetable" options={{ title: 'Timetable', tabBarIcon: tabIcon('clock'), ...tabHref(open, CHILD_BOTTOM_TABS.timetable) }} />
      <Tabs.Screen name="homework" options={{ title: 'Homework', tabBarIcon: tabIcon('book-open'), ...tabHref(open, CHILD_BOTTOM_TABS.homework) }} />
      <Tabs.Screen name="marks" options={{ title: 'Marks', tabBarIcon: tabIcon('award'), ...tabHref(open, CHILD_BOTTOM_TABS.marks) }} />
      <Tabs.Screen name="notices" options={{ title: 'Notices', tabBarIcon: tabIcon('bell'), ...tabHref(open, CHILD_BOTTOM_TABS.notices) }} />
    </Tabs>
  );
}
