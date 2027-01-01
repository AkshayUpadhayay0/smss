import { useLocalSearchParams } from 'expo-router';
import { AdminEmployeeDetail } from '../../../src/features/admin/people/EmployeeScreens';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function Route() {
  const { employeeId } = useLocalSearchParams<{ employeeId?: string }>();
  return (
    <OnlyOpen feature="EMPLOYEES" home="/(admin)">
      <AdminEmployeeDetail employeeId={employeeId ?? ''} />
    </OnlyOpen>
  );
}
