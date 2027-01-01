import { AdminAssessments } from '../../src/features/admin/academics/AssessmentsScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="ASSESSMENTS" home="/(admin)">
      <AdminAssessments />
    </OnlyOpen>
  );
}
