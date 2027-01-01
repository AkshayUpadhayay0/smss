import { useRouter, type Href } from 'expo-router';
import type { IconName } from '../../../components/Icon';
import { adminColors } from '../theme';
import { AdminScreen, MenuRow, PageHeader } from '../ui';

const ITEMS: { title: string; subtitle: string; icon: IconName; route: string }[] = [
  { title: 'Fee types', subtitle: 'Tuition, transport, exam …', icon: 'tag', route: 'fee-types' },
  { title: 'Fee structures', subtitle: 'What each class pays in a year', icon: 'list', route: 'fee-structures' },
  { title: 'Concessions', subtitle: 'Discounts', icon: 'percent', route: 'fee-concessions' },
  { title: 'Tax types', subtitle: 'Tax chosen at payment', icon: 'file-text', route: 'tax-types' },
  { title: 'Late fee', subtitle: 'The rule and its history', icon: 'alert-circle', route: 'late-fee-rule' },
];

export function AdminFeeSetupMenu() {
  const router = useRouter();
  return (
    <AdminScreen header={<PageHeader back title="Fee Setup" />}>
      {ITEMS.map((i) => (
        <MenuRow key={i.route} title={i.title} subtitle={i.subtitle} icon={i.icon} color={adminColors.green} onPress={() => router.push(`/(admin)/${i.route}` as Href)} />
      ))}
    </AdminScreen>
  );
}
