import { AdminSectionChange } from '../../src/features/admin/lifecycle/SectionChangeScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="SECTION_CHANGE" home="/(admin)">
      <AdminSectionChange />
    </OnlyOpen>
  );
}
