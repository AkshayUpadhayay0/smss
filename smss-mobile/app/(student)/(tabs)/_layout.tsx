import { Tabs } from 'expo-router';
import { tabIcon, tabScreenOptions } from '../../../src/components/TabBar';
import { useIsOpen } from '../../../src/features/lock/queries';
import { STUDENT_TABS, tabHref } from '../../../src/features/lock/rules';

export default function TabsLayout() {
  const open = useIsOpen();
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="timetable" options={{ title: 'Timetable', tabBarIcon: tabIcon('clock'), ...tabHref(open, STUDENT_TABS.timetable) }} />
      <Tabs.Screen name="homework" options={{ title: 'Homework', tabBarIcon: tabIcon('book-open'), ...tabHref(open, STUDENT_TABS.homework) }} />
      <Tabs.Screen name="marks" options={{ title: 'Marks', tabBarIcon: tabIcon('award'), ...tabHref(open, STUDENT_TABS.marks) }} />
      <Tabs.Screen name="notices" options={{ title: 'Notices', tabBarIcon: tabIcon('bell'), ...tabHref(open, STUDENT_TABS.notices) }} />
    </Tabs>
  );
}
