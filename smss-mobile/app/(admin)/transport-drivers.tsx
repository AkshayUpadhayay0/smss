import { AdminDrivers } from '../../src/features/admin/transport/DriversScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="TRANSPORT" home="/(admin)">
      <AdminDrivers />
    </OnlyOpen>
  );
}
