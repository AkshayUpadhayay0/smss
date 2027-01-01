import { AdminPendingDocuments } from '../../src/features/admin/people/PendingDocsScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="STUDENTS" home="/(admin)">
      <AdminPendingDocuments />
    </OnlyOpen>
  );
}
