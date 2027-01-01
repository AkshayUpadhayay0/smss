import { AdminMarks } from '../../../src/features/admin/exams/MarksScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function MarksTab() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(teacher)/(tabs)">
      <AdminMarks title="Enter marks" subtitle="Examinations" emptyMessage="Exams of your classes and subjects show here once the school sets them up." />
    </OnlyOpen>
  );
}
