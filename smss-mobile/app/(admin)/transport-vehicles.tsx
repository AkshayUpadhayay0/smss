import { AdminVehicles } from '../../src/features/admin/transport/VehiclesScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="TRANSPORT" home="/(admin)">
      <AdminVehicles />
    </OnlyOpen>
  );
}
