import { useLocalSearchParams } from 'expo-router';
import { OnlyOpen } from '../../../src/features/lock/components';
import { PickClass } from '../../../src/features/teacher/PickClass';

export default function Route() {
  const { what } = useLocalSearchParams<{ what: string }>();
  const students = what === 'students';
  return (
    <OnlyOpen feature={students ? 'STUDENTS' : 'ATTENDANCE'} home="/(teacher)/(tabs)">
      <PickClass what={students ? 'students' : 'report'} />
    </OnlyOpen>
  );
}
