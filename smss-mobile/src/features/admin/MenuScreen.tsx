import { useRouter, type Href } from 'expo-router';
import { Text } from '../../components/Text';
import { useIsOpen } from '../lock/queries';
import type { MenuItem } from './menus';
import { useSchoolAdminDashboard } from './queries';
import { palette } from '../../components/look/theme';
import { AppScreen, MenuRow, PageHeader, Panel } from '../../components/look/ui';
import type { SchoolAdminDashboard } from '../../api/admin';

/** A tab menu (Students, Fees, Staff). `count` is the line under the title, once the dashboard figures are in. */
export function MenuScreen({ title, color, items, count }: { title: string; color: string; items: MenuItem[]; count: (d: SchoolAdminDashboard) => string | null }) {
  const router = useRouter();
  const open = useIsOpen();
  const d = useSchoolAdminDashboard().data;
  return (
    <AppScreen header={<PageHeader title={title} subtitle={d ? count(d) : null} />}>
      {items.some((i) => !i.route) ? (
        <Panel>
          <Text variant="small" color={palette.muted}>
            Greyed items are not in the app yet. Please use SMSS on the web for them.
          </Text>
        </Panel>
      ) : null}
      {items
        .filter((i) => open(i.feature))
        .map((i) => (
          <MenuRow key={i.title} title={i.title} subtitle={i.subtitle} icon={i.icon} color={color} onPress={i.route ? () => router.push(i.route as Href) : undefined} />
        ))}
    </AppScreen>
  );
}
