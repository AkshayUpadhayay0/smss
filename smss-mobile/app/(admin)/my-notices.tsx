import { AdminMyNotices } from '../../src/features/admin/daily/NoticesScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="NOTICES" home="/(admin)">
      <AdminMyNotices />
    </OnlyOpen>
  );
}
