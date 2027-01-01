import { AdminLookup, LOOKUPS } from '../../src/features/admin/setup/LookupScreen';

export default function Route() {
  return <AdminLookup config={LOOKUPS.designations} />;
}
