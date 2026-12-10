import { DisclosureScreen } from '../../src/features/driver/DisclosureScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function DisclosureRoute() {
  return (
    <OnlyOpen feature="LIVE_TRACKING" home="/(driver)">
      <DisclosureScreen />
    </OnlyOpen>
  );
}
