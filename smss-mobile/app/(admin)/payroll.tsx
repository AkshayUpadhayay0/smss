import { AdminPayroll } from '../../src/features/admin/money/PayrollScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FINANCE" home="/(admin)">
      <AdminPayroll />
    </OnlyOpen>
  );
}
