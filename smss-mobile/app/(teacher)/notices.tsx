import { OnlyOpen } from '../../src/features/lock/components';
import { AdminMyNotices } from '../../src/features/admin/daily/NoticesScreen';

export default function Route() {
  return (
    <OnlyOpen feature="NOTICES" home="/(teacher)/(tabs)">
      <AdminMyNotices />
    </OnlyOpen>
  );
}
