import { AdminPromotion } from '../../src/features/admin/lifecycle/PromotionScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="PROMOTION" home="/(admin)">
      <AdminPromotion />
    </OnlyOpen>
  );
}
