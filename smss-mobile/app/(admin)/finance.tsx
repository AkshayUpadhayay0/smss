import { AdminFinanceMenu } from '../../src/features/admin/money/FinanceMenu';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FINANCE" home="/(admin)">
      <AdminFinanceMenu />
    </OnlyOpen>
  );
}
