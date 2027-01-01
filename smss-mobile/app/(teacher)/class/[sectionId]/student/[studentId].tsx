import { useLocalSearchParams } from 'expo-router';
import { OnlyOpen } from '../../../../../src/features/lock/components';
import { TeacherStudentProfile } from '../../../../../src/features/teacher/StudentProfileScreen';

export default function Route() {
  const { sectionId, studentId } = useLocalSearchParams<{ sectionId: string; studentId: string }>();
  return (
    <OnlyOpen feature="STUDENTS" home="/(teacher)/(tabs)">
      <TeacherStudentProfile sectionId={Number(sectionId)} studentId={studentId} />
    </OnlyOpen>
  );
}
