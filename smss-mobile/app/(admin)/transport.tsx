import { AdminTransportMenu } from '../../src/features/admin/transport/Menu';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="TRANSPORT" home="/(admin)">
      <AdminTransportMenu />
    </OnlyOpen>
  );
}
