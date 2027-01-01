import { useLocalSearchParams } from 'expo-router';
import { AdminLeaves } from '../../src/features/admin/daily/LeaveScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  return (
    <OnlyOpen feature="LEAVE" home="/(admin)">
      <AdminLeaves initial={tab === 'student' ? 'student' : 'staff'} />
    </OnlyOpen>
  );
}
