import { AdminStudentBuses } from '../../src/features/admin/transport/StudentBusesScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="TRANSPORT" home="/(admin)">
      <AdminStudentBuses />
    </OnlyOpen>
  );
}
