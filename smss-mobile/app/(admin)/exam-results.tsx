import { AdminResults } from '../../src/features/admin/exams/ResultsScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(admin)">
      <AdminResults />
    </OnlyOpen>
  );
}
