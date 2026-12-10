import { StudentMarks } from '../../../src/features/student/MarksScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function MarksTab() {
  return (
    <OnlyOpen feature="ASSESSMENTS" home="/(student)/(tabs)">
      <StudentMarks />
    </OnlyOpen>
  );
}
