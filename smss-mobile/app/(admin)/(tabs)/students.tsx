import { MenuScreen } from '../../../src/features/admin/MenuScreen';
import { useIsAdmissionStaff } from '../../../src/features/admission/access';
import { AdmissionStudents } from '../../../src/features/admission/StudentsScreen';
import { STUDENT_MENU } from '../../../src/features/admin/menus';
import { palette } from '../../../src/components/look/theme';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function AdminStudents() {
  const staff = useIsAdmissionStaff();
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      {staff ? <AdmissionStudents /> : <MenuScreen title="Students" color={palette.pink} items={STUDENT_MENU} count={(d) => `${d.totalStudents} enrolled`} />}
    </OnlyOpen>
  );
}
