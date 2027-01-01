import { useRouter, type Href } from 'expo-router';
import type { FeatureCode } from '../../lock/rules';
import { useIsOpen } from '../../lock/queries';
import type { IconName } from '../../../components/Icon';
import { palette } from '../../../components/look/theme';
import { AppScreen, MenuRow, PageHeader } from '../../../components/look/ui';

const ITEMS: { title: string; subtitle: string; icon: IconName; route: string; also?: FeatureCode }[] = [
  { title: 'Expenses', subtitle: 'Add, edit, void, bills', icon: 'arrow-up-right', route: 'expenses' },
  { title: 'Other income', subtitle: 'Money received, not fees', icon: 'arrow-down-left', route: 'income' },
  { title: 'Payroll', subtitle: 'Mark salaries paid, salary slips', icon: 'users', route: 'payroll' },
  { title: 'Transactions', subtitle: 'All money in and out', icon: 'list', route: 'transactions' },
  { title: 'Cash book', subtitle: 'Cash in hand by day', icon: 'book', route: 'cash-book' },
  { title: 'Reports', subtitle: 'By financial or academic year', icon: 'bar-chart-2', route: 'finance-reports' },
  { title: 'Vehicle earnings', subtitle: 'Per bus', icon: 'truck', route: 'vehicle-earnings', also: 'TRANSPORT' },
];

export function AdminFinanceMenu() {
  const router = useRouter();
  const open = useIsOpen();
  return (
    <AppScreen header={<PageHeader back title="Finance" subtitle="School money" />}>
      {ITEMS.filter((i) => !i.also || open(i.also)).map((i) => (
        <MenuRow key={i.route} title={i.title} subtitle={i.subtitle} icon={i.icon} color={palette.green} onPress={() => router.push(`/(admin)/${i.route}` as Href)} />
      ))}
    </AppScreen>
  );
}
