import { AdminLookup, LOOKUPS } from '../../src/features/admin/setup/LookupScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FEE_SETUP" home="/(admin)">
      <AdminLookup config={LOOKUPS.feeTypes} />
    </OnlyOpen>
  );
}
