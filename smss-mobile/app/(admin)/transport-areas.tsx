import { AdminAreas } from '../../src/features/admin/transport/AreasScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="TRANSPORT" home="/(admin)">
      <AdminAreas />
    </OnlyOpen>
  );
}
