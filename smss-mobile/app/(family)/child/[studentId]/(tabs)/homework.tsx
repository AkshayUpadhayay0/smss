import { OnlyOpen } from '../../../../../src/features/lock/components';
import { StudentHomework } from '../../../../../src/features/student/HomeworkScreen';

export default function Route() {
  return (
    <OnlyOpen feature="HOMEWORK" home="/(family)/(tabs)">
      <StudentHomework />
    </OnlyOpen>
  );
}
