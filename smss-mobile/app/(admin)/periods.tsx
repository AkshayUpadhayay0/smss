import { AdminPeriods } from '../../src/features/admin/academics/PeriodsScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="TIMETABLE" home="/(admin)">
      <AdminPeriods />
    </OnlyOpen>
  );
}
