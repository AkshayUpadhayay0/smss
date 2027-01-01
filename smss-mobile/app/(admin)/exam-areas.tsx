import { AdminActivityAreas } from '../../src/features/admin/exams/ScalesScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(admin)">
      <AdminActivityAreas />
    </OnlyOpen>
  );
}
