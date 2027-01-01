import { OnlyOpen } from '../../../../src/features/lock/components';
import { StudentCalendar } from '../../../../src/features/student/CalendarScreen';

export default function Route() {
  return (
    <OnlyOpen feature="CALENDAR" home="/(family)/(tabs)">
      <StudentCalendar />
    </OnlyOpen>
  );
}
