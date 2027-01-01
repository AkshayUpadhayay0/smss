import { AdminAdjustments } from '../../src/features/admin/inventory/StockScreens';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="INVENTORY" home="/(admin)">
      <AdminAdjustments />
    </OnlyOpen>
  );
}
