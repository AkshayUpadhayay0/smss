import { AdminHome } from '../../../src/features/admin/HomeScreen';
import { useIsAdmissionStaff } from '../../../src/features/admission/access';
import { AdmissionHome } from '../../../src/features/admission/HomeScreen';

export default function AdminIndex() {
  return useIsAdmissionStaff() ? <AdmissionHome /> : <AdminHome />;
}
