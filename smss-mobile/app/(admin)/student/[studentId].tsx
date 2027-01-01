import { useLocalSearchParams } from 'expo-router';
import { AdminStudentProfile } from '../../../src/features/admin/people/StudentProfileScreen';
import { useIsAdmissionStaff } from '../../../src/features/admission/access';
import { AdmissionStudentProfile } from '../../../src/features/admission/StudentProfileScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function Route() {
  const { studentId } = useLocalSearchParams<{ studentId?: string }>();
  const staff = useIsAdmissionStaff();
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      {staff ? <AdmissionStudentProfile studentId={studentId ?? ''} /> : <AdminStudentProfile studentId={studentId ?? ''} />}
    </OnlyOpen>
  );
}
