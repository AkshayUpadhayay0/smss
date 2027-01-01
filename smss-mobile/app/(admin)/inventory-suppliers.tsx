import { AdminSuppliers } from '../../src/features/admin/inventory/SuppliersScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="INVENTORY" home="/(admin)">
      <AdminSuppliers />
    </OnlyOpen>
  );
}
