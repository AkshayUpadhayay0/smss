import { useLocalSearchParams } from 'expo-router';
import { AdminStudentFees } from '../../../src/features/admin/money/StudentFeesScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function Route() {
  const { studentId, name } = useLocalSearchParams<{ studentId?: string; name?: string }>();
  return (
    <OnlyOpen feature="FEES" home="/(admin)">
      <AdminStudentFees studentId={studentId ?? ''} name={name ?? studentId ?? ''} />
    </OnlyOpen>
  );
}
