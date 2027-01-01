import { AdminStudents } from '../../src/features/admin/people/StudentsScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      <AdminStudents />
    </OnlyOpen>
  );
}
