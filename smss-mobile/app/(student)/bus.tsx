import { MyBusScreen } from '../../src/features/student/bus/MyBusScreen';
import { OnlyOpen } from '../../src/features/lock/components';

// A detail screen above the tabs: no tab bar (Student only: the (student) group is guarded by the root layout).
export default function Bus() {
  return (
    <OnlyOpen feature="LIVE_TRACKING" home="/(student)/(tabs)">
      <MyBusScreen />
    </OnlyOpen>
  );
}
