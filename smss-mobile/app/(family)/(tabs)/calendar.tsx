import { FamilyCalendar } from '../../../src/features/family/CalendarScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function CalendarTab() {
  return (
    <OnlyOpen feature="CALENDAR" home="/(family)/(tabs)">
      <FamilyCalendar />
    </OnlyOpen>
  );
}
