import { AdminTimetable } from '../../src/features/admin/academics/TimetableScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="TIMETABLE" home="/(admin)">
      <AdminTimetable />
    </OnlyOpen>
  );
}
