import { useLocalSearchParams } from 'expo-router';
import { ClassScreen } from '../../../../src/features/teacher/ClassScreen';

// A detail screen above the tabs. Each action inside it is hidden when its module is locked.
export default function Route() {
  const { sectionId } = useLocalSearchParams<{ sectionId: string }>();
  return <ClassScreen sectionId={Number(sectionId)} />;
}
