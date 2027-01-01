import { OnlyOpen } from '../../src/features/lock/components';
import { StudentFees } from '../../src/features/student/FeesScreen';

export default function Route() {
  return (
    <OnlyOpen feature="FEES" home="/(student)/(tabs)">
      <StudentFees />
    </OnlyOpen>
  );
}
