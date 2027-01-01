import { MenuScreen } from '../../../src/features/admin/MenuScreen';
import { STUDENT_MENU } from '../../../src/features/admin/menus';
import { adminColors } from '../../../src/features/admin/theme';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function AdminStudents() {
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      <MenuScreen title="Students" color={adminColors.pink} items={STUDENT_MENU} count={(d) => `${d.totalStudents} enrolled`} />
    </OnlyOpen>
  );
}
