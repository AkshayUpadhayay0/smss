import { AdminFeeStructures } from '../../src/features/admin/feesetup/StructuresScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FEE_SETUP" home="/(admin)">
      <AdminFeeStructures />
    </OnlyOpen>
  );
}
