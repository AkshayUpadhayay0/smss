import { AdminBook } from '../../src/features/admin/money/BookScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FINANCE" home="/(admin)">
      <AdminBook kind="EXPENSE" />
    </OnlyOpen>
  );
}
