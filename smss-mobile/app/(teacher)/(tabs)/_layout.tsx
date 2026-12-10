import { Tabs } from 'expo-router';
import { tabIcon, tabScreenOptions } from '../../../src/components/TabBar';
import { useIsOpen } from '../../../src/features/lock/queries';
import { TEACHER_TABS, tabHref } from '../../../src/features/lock/rules';

export default function TabsLayout() {
  const open = useIsOpen();
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: tabIcon('home') }} />
      <Tabs.Screen name="attendance" options={{ title: 'Attendance', tabBarIcon: tabIcon('check-square'), ...tabHref(open, TEACHER_TABS.attendance) }} />
      <Tabs.Screen name="homework" options={{ title: 'Homework', tabBarIcon: tabIcon('book-open'), ...tabHref(open, TEACHER_TABS.homework) }} />
      <Tabs.Screen name="marks" options={{ title: 'Marks', tabBarIcon: tabIcon('award'), ...tabHref(open, TEACHER_TABS.marks) }} />
      <Tabs.Screen name="leave" options={{ title: 'Leave', tabBarIcon: tabIcon('calendar'), ...tabHref(open, TEACHER_TABS.leave) }} />
    </Tabs>
  );
}
