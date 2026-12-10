import { FamilyNotices } from '../../../src/features/family/NoticesScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function NoticesTab() {
  return (
    <OnlyOpen feature="NOTICES" home="/(family)/(tabs)">
      <FamilyNotices />
    </OnlyOpen>
  );
}
