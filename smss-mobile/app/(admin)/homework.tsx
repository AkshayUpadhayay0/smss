import { AdminHomework } from '../../src/features/admin/daily/HomeworkScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="HOMEWORK" home="/(admin)">
      <AdminHomework />
    </OnlyOpen>
  );
}
