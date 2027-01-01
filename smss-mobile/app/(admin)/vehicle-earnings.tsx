import { AdminVehicleEarnings } from '../../src/features/admin/money/ReportScreens';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FINANCE" home="/(admin)">
      <OnlyOpen feature="TRANSPORT" home="/(admin)">
        <AdminVehicleEarnings />
      </OnlyOpen>
    </OnlyOpen>
  );
}
