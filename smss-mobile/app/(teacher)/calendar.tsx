import { OnlyOpen } from '../../src/features/lock/components';
import { TeacherCalendar } from '../../src/features/teacher/CalendarScreen';

export default function Route() {
  return (
    <OnlyOpen feature="CALENDAR" home="/(teacher)/(tabs)">
      <TeacherCalendar />
    </OnlyOpen>
  );
}
