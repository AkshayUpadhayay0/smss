import { AdminCertificates } from '../../src/features/admin/lifecycle/CertificatesScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="TRANSFER_CERTIFICATES" home="/(admin)">
      <AdminCertificates />
    </OnlyOpen>
  );
}
