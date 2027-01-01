import { MenuScreen } from '../../../src/features/admin/MenuScreen';
import { useIsAdmissionStaff } from '../../../src/features/admission/access';
import { AdminEmployees } from '../../../src/features/admin/people/EmployeeScreens';
import { STAFF_MENU } from '../../../src/features/admin/menus';
import { palette } from '../../../src/components/look/theme';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function AdminStaff() {
  const staff = useIsAdmissionStaff();
  return (
    <OnlyOpen feature="EMPLOYEES" home="/(admin)">
      {staff ? <AdminEmployees tab /> : <MenuScreen title="Employees" color={palette.blue} items={STAFF_MENU} count={(d) => `${d.employees.total} active`} />}
    </OnlyOpen>
  );
}
