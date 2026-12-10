import { BatteryScreen } from '../../src/features/driver/BatteryScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function BatteryRoute() {
  return (
    <OnlyOpen feature="LIVE_TRACKING" home="/(driver)">
      <BatteryScreen />
    </OnlyOpen>
  );
}
