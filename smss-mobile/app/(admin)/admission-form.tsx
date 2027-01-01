import { useLocalSearchParams } from 'expo-router';
import { AdminAdmissionForm } from '../../src/features/admin/people/AdmissionForm';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      <AdminAdmissionForm admissionId={id ? Number(id) : null} />
    </OnlyOpen>
  );
}
