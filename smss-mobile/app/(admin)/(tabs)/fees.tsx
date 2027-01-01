import { MenuScreen } from '../../../src/features/admin/MenuScreen';
import { FEE_MENU } from '../../../src/features/admin/menus';
import { adminColors } from '../../../src/features/admin/theme';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function AdminFees() {
  return (
    <OnlyOpen feature="FEES" home="/(admin)">
      <MenuScreen title="Fees" color={adminColors.green} items={FEE_MENU} count={() => 'Collect and track fees'} />
    </OnlyOpen>
  );
}
