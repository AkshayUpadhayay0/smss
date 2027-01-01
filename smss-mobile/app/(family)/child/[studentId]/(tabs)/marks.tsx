import { OnlyOpen } from '../../../../../src/features/lock/components';
import { StudentMarks } from '../../../../../src/features/student/MarksScreen';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(family)/(tabs)">
      <StudentMarks />
    </OnlyOpen>
  );
}
