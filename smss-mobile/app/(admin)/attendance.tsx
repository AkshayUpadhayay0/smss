import { AdminAttendance } from '../../src/features/admin/daily/AttendanceScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="ATTENDANCE" home="/(admin)">
      <AdminAttendance />
    </OnlyOpen>
  );
}
