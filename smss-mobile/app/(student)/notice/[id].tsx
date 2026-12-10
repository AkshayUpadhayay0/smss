import { NoticeDetail } from '../../../src/features/student/NoticeDetailScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function Notice() {
  return (
    <OnlyOpen feature="NOTICES" home="/(student)/(tabs)">
      <NoticeDetail />
    </OnlyOpen>
  );
}
