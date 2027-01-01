import { AdminAddStudent } from '../../src/features/admin/people/AddStudentScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      <AdminAddStudent />
    </OnlyOpen>
  );
}
