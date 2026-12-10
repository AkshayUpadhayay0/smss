import { StudentHomework } from '../../../src/features/student/HomeworkScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function HomeworkTab() {
  return (
    <OnlyOpen feature="HOMEWORK" home="/(student)/(tabs)">
      <StudentHomework />
    </OnlyOpen>
  );
}
