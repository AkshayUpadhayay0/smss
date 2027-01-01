import { OnlyOpen } from '../../../../../src/features/lock/components';
import { StudentNotices } from '../../../../../src/features/student/NoticesScreen';

export default function Route() {
  return (
    <OnlyOpen feature="NOTICES" home="/(family)/(tabs)">
      <StudentNotices />
    </OnlyOpen>
  );
}
