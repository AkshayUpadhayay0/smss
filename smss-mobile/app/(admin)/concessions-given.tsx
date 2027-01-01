import { AdminConcessionsGiven } from '../../src/features/admin/money/FeeScreens';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FEES" home="/(admin)">
      <AdminConcessionsGiven />
    </OnlyOpen>
  );
}
