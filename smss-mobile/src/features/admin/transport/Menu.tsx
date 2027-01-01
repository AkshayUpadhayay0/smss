import { useRouter, type Href } from 'expo-router';
import type { IconName } from '../../../components/Icon';
import { useIsOpen } from '../../lock/queries';
import { palette } from '../../../components/look/theme';
import { AppScreen, MenuRow, PageHeader } from '../../../components/look/ui';

const ITEMS: { title: string; subtitle: string; icon: IconName; route: string }[] = [
  { title: 'Areas', subtitle: 'Places covered and their fee', icon: 'map', route: 'transport-areas' },
  { title: 'Vehicles', subtitle: 'Buses, PUC and insurance', icon: 'truck', route: 'transport-vehicles' },
  { title: 'Drivers', subtitle: 'Licence, areas and login', icon: 'user', route: 'transport-drivers' },
  { title: 'Student buses', subtitle: 'Which bus each student uses', icon: 'users', route: 'student-buses' },
];

export function AdminTransportMenu() {
  const router = useRouter();
  const open = useIsOpen();
  const items = open('LIVE_TRACKING') ? [...ITEMS, { title: 'Live dashboard', subtitle: 'Where the buses are', icon: 'map-pin' as IconName, route: 'live' }] : ITEMS;
  return (
    <AppScreen header={<PageHeader back title="Transport" subtitle="Buses, drivers and areas" />}>
      {items.map((i) => (
        <MenuRow key={i.route} title={i.title} subtitle={i.subtitle} icon={i.icon} color={palette.orange} onPress={() => router.push(`/(admin)/${i.route}` as Href)} />
      ))}
    </AppScreen>
  );
}
