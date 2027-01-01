import { AdminInventoryItems } from '../../src/features/admin/inventory/ItemsScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="INVENTORY" home="/(admin)">
      <AdminInventoryItems />
    </OnlyOpen>
  );
}
