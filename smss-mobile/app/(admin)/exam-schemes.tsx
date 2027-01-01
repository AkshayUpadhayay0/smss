import { AdminSchemes } from '../../src/features/admin/exams/SchemesScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(admin)">
      <AdminSchemes />
    </OnlyOpen>
  );
}
