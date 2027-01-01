import { AdminExamsMenu } from '../../src/features/admin/exams/Menu';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(admin)">
      <AdminExamsMenu />
    </OnlyOpen>
  );
}
