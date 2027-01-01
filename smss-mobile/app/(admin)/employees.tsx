import { AdminEmployees } from '../../src/features/admin/people/EmployeeScreens';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EMPLOYEES" home="/(admin)">
      <AdminEmployees />
    </OnlyOpen>
  );
}
