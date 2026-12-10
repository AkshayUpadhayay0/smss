import { TeacherLeave } from '../../../src/features/teacher/LeaveTab';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function LeaveTab() {
  return (
    <OnlyOpen feature="LEAVE" home="/(teacher)/(tabs)">
      <TeacherLeave />
    </OnlyOpen>
  );
}
