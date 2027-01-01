import { useLocalSearchParams } from 'expo-router';
import { AdminAdmissionDetail } from '../../../src/features/admin/people/AdmissionsScreens';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function Route() {
  const { admissionId } = useLocalSearchParams<{ admissionId?: string }>();
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      <AdminAdmissionDetail admissionId={Number(admissionId)} />
    </OnlyOpen>
  );
}
