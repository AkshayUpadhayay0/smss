import { TeacherHomework } from '../../../src/features/teacher/HomeworkTab';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function HomeworkTab() {
  return (
    <OnlyOpen feature="HOMEWORK" home="/(teacher)/(tabs)">
      <TeacherHomework />
    </OnlyOpen>
  );
}
