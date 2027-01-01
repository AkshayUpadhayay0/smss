import { AdminCalendar } from '../../src/features/admin/daily/CalendarScreen';
import { useIsAdmissionStaff } from '../../src/features/admission/access';
import { AdmissionCalendar } from '../../src/features/admission/CalendarScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  const staff = useIsAdmissionStaff();
  return (
    <OnlyOpen feature="CALENDAR" home="/(admin)">
      {staff ? <AdmissionCalendar /> : <AdminCalendar />}
    </OnlyOpen>
  );
}
