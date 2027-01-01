import { AdminInventoryMenu } from '../../src/features/admin/inventory/Menu';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="INVENTORY" home="/(admin)">
      <AdminInventoryMenu />
    </OnlyOpen>
  );
}
