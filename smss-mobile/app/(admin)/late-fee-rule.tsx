import { AdminLateFee } from '../../src/features/admin/feesetup/LateFeeScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FEE_SETUP" home="/(admin)">
      <AdminLateFee />
    </OnlyOpen>
  );
}
