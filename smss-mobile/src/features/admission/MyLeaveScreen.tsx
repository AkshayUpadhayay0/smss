import { useAdmissionSummary } from '../admin/queries';
import { MyLeave } from '../teacher/MyLeaveScreen';

export function AdmissionMyLeave() {
  const summary = useAdmissionSummary(); // the SERVER's date
  return <MyLeave today={summary.data?.today} loading={summary.isPending} error={summary.error} retry={() => void summary.refetch()} />;
}
