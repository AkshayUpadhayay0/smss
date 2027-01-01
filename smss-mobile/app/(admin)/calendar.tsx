import { AdminCalendar } from '../../src/features/admin/daily/CalendarScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="CALENDAR" home="/(admin)">
      <AdminCalendar />
    </OnlyOpen>
  );
}
