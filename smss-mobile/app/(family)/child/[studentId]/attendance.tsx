import { OnlyOpen } from '../../../../src/features/lock/components';
import { AttendanceScreen } from '../../../../src/features/student/AttendanceScreen';

export default function Route() {
  return (
    <OnlyOpen feature="ATTENDANCE" home="/(family)/(tabs)">
      <AttendanceScreen />
    </OnlyOpen>
  );
}
