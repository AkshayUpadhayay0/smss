import { AttendanceScreen } from '../../src/features/student/AttendanceScreen';
import { OnlyOpen } from '../../src/features/lock/components';

// A detail screen above the tabs: no tab bar.
export default function Attendance() {
  return (
    <OnlyOpen feature="ATTENDANCE" home="/(student)/(tabs)">
      <AttendanceScreen />
    </OnlyOpen>
  );
}
