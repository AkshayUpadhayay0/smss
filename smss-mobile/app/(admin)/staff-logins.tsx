import { AdminStaffLogins } from '../../src/features/admin/people/LoginScreens';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EMPLOYEES" home="/(admin)">
      <AdminStaffLogins />
    </OnlyOpen>
  );
}
