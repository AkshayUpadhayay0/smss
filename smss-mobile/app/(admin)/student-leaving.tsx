import { AdminLeaving } from '../../src/features/admin/lifecycle/LeavingScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="STUDENT_LEAVING" home="/(admin)">
      <AdminLeaving />
    </OnlyOpen>
  );
}
