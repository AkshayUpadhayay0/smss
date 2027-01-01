import { OnlyOpen } from '../../../../src/features/lock/components';
import { StudentLeaveScreen } from '../../../../src/features/student/LeaveScreen';

export default function Route() {
  return (
    <OnlyOpen feature="LEAVE" home="/(family)/(tabs)">
      <StudentLeaveScreen />
    </OnlyOpen>
  );
}
