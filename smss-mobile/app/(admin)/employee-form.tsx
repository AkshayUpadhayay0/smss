import { useLocalSearchParams } from 'expo-router';
import { AdminEmployeeForm } from '../../src/features/admin/people/EmployeeScreens';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <OnlyOpen feature="EMPLOYEES" home="/(admin)">
      <AdminEmployeeForm employeeId={id ?? null} />
    </OnlyOpen>
  );
}
