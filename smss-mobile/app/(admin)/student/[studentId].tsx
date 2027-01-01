import { useLocalSearchParams } from 'expo-router';
import { AdminStudentProfile } from '../../../src/features/admin/people/StudentProfileScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function Route() {
  const { studentId } = useLocalSearchParams<{ studentId?: string }>();
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      <AdminStudentProfile studentId={studentId ?? ''} />
    </OnlyOpen>
  );
}
