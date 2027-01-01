import { AdminAdmissions } from '../../../src/features/admin/people/AdmissionsScreens';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      <AdminAdmissions tab />
    </OnlyOpen>
  );
}
