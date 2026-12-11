import { useLocalSearchParams } from 'expo-router';
import { OnlyOpen } from '../../../../src/features/lock/components';
import { ClassStudents } from '../../../../src/features/teacher/ClassStudents';

export default function Route() {
  const { sectionId } = useLocalSearchParams<{ sectionId: string }>();
  return (
    <OnlyOpen feature="STUDENTS" home="/(teacher)/(tabs)">
      <ClassStudents sectionId={Number(sectionId)} />
    </OnlyOpen>
  );
}
