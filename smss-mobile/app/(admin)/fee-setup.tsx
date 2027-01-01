import { AdminFeeSetupMenu } from '../../src/features/admin/feesetup/Menu';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FEE_SETUP" home="/(admin)">
      <AdminFeeSetupMenu />
    </OnlyOpen>
  );
}
