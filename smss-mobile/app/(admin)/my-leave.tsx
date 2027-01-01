import { AdmissionMyLeave } from '../../src/features/admission/MyLeaveScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="LEAVE" home="/(admin)">
      <AdmissionMyLeave />
    </OnlyOpen>
  );
}
