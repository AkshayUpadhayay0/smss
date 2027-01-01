import { AdminFinanceReports } from '../../src/features/admin/money/ReportScreens';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="FINANCE" home="/(admin)">
      <AdminFinanceReports />
    </OnlyOpen>
  );
}
