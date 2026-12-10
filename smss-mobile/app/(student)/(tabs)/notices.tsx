import { StudentNotices } from '../../../src/features/student/NoticesScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function NoticesTab() {
  return (
    <OnlyOpen feature="NOTICES" home="/(student)/(tabs)">
      <StudentNotices />
    </OnlyOpen>
  );
}
