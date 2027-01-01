import { AdminAttendanceReport } from '../../src/features/admin/daily/ReportScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="ATTENDANCE" home="/(admin)">
      <AdminAttendanceReport />
    </OnlyOpen>
  );
}
