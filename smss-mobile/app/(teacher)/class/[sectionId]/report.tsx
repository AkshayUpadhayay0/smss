import { useLocalSearchParams } from 'expo-router';
import { OnlyOpen } from '../../../../src/features/lock/components';
import { ClassReport } from '../../../../src/features/teacher/ClassReport';

export default function Route() {
  const { sectionId } = useLocalSearchParams<{ sectionId: string }>();
  return (
    <OnlyOpen feature="ATTENDANCE" home="/(teacher)/(tabs)">
      <ClassReport sectionId={Number(sectionId)} />
    </OnlyOpen>
  );
}
