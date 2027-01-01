import { AdminMarks } from '../../src/features/admin/exams/MarksScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(admin)">
      <AdminMarks />
    </OnlyOpen>
  );
}
