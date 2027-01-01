import { AdminCardSettings } from '../../src/features/admin/exams/SettingsScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(admin)">
      <AdminCardSettings />
    </OnlyOpen>
  );
}
