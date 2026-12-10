import { TeacherAttendanceTab } from '../../../src/features/teacher/AttendanceTab';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function AttendanceTab() {
  return (
    <OnlyOpen feature="ATTENDANCE" home="/(teacher)/(tabs)">
      <TeacherAttendanceTab />
    </OnlyOpen>
  );
}
