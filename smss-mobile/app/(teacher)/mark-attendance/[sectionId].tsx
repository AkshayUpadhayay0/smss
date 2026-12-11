import { useLocalSearchParams } from 'expo-router';
import { MarkAttendanceScreen } from '../../../src/features/teacher/MarkAttendanceScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

// A detail screen above the tabs: no tab bar.
export default function MarkAttendance() {
  const { sectionId } = useLocalSearchParams<{ sectionId: string }>();
  return (
    <OnlyOpen feature="ATTENDANCE" home="/(teacher)/(tabs)">
      {/* keyed: nothing typed or shown for one class survives into another */}
      <MarkAttendanceScreen key={sectionId} sectionId={Number(sectionId)} />
    </OnlyOpen>
  );
}
