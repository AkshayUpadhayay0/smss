import { OnlyOpen } from '../../src/features/lock/components';
import { TeacherAssessments } from '../../src/features/teacher/AssessmentsScreen';

export default function Route() {
  return (
    <OnlyOpen feature="ASSESSMENTS" home="/(teacher)/(tabs)">
      <TeacherAssessments />
    </OnlyOpen>
  );
}
