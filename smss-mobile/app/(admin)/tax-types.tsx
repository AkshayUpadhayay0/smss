import { AdminTaxTypes } from '../../src/features/admin/feesetup/ListScreens';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FEE_SETUP" home="/(admin)">
      <AdminTaxTypes />
    </OnlyOpen>
  );
}
