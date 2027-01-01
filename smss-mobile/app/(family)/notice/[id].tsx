import { OnlyOpen } from '../../../src/features/lock/components';
import { NoticeDetail } from '../../../src/features/student/NoticeDetailScreen';

export default function Route() {
  return (
    <OnlyOpen feature="NOTICES" home="/(family)/(tabs)">
      <NoticeDetail />
    </OnlyOpen>
  );
}
