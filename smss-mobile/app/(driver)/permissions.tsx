import { PermissionsScreen } from '../../src/features/driver/PermissionsScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function PermissionsRoute() {
  return (
    <OnlyOpen feature="LIVE_TRACKING" home="/(driver)">
      <PermissionsScreen />
    </OnlyOpen>
  );
}
