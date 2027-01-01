import { AdminClassReport } from '../../src/features/admin/exams/ClassReportScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(admin)">
      <AdminClassReport />
    </OnlyOpen>
  );
}
