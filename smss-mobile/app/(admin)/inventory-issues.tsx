import { AdminIssues } from '../../src/features/admin/inventory/IssuesScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="INVENTORY" home="/(admin)">
      <AdminIssues />
    </OnlyOpen>
  );
}
