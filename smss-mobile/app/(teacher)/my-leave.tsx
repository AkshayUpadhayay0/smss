import { OnlyOpen } from '../../src/features/lock/components';
import { TeacherMyLeave } from '../../src/features/teacher/MyLeaveScreen';

export default function Route() {
  return (
    <OnlyOpen feature="LEAVE" home="/(teacher)/(tabs)">
      <TeacherMyLeave />
    </OnlyOpen>
  );
}
