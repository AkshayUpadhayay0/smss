import { AdminLive } from '../../src/features/admin/daily/LiveScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="LIVE_TRACKING" home="/(admin)">
      <AdminLive />
    </OnlyOpen>
  );
}
