import { AdminImport } from '../../src/features/admin/lifecycle/ImportScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      <AdminImport />
    </OnlyOpen>
  );
}
