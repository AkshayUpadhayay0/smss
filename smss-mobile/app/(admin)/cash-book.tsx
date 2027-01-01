import { AdminCashBook } from '../../src/features/admin/money/LedgerScreens';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FINANCE" home="/(admin)">
      <AdminCashBook />
    </OnlyOpen>
  );
}
