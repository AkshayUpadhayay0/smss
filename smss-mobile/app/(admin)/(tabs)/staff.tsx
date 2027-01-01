import { MenuScreen } from '../../../src/features/admin/MenuScreen';
import { STAFF_MENU } from '../../../src/features/admin/menus';
import { adminColors } from '../../../src/features/admin/theme';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function AdminStaff() {
  return (
    <OnlyOpen feature="EMPLOYEES" home="/(admin)">
      <MenuScreen title="Employees" color={adminColors.blue} items={STAFF_MENU} count={(d) => `${d.employees.total} active`} />
    </OnlyOpen>
  );
}
