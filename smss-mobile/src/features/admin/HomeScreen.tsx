import { useQuery } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { getUnreadCount } from '../../api/adminDaily';
import { useSession } from '../../auth/session';
import { Icon, type IconName } from '../../components/Icon';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { env } from '../../config/env';
import { initials } from '../../lib/format';
import { MIN_TOUCH } from '../../theme/tokens';
import { useIsOpen } from '../lock/queries';
import type { FeatureCode } from '../lock/rules';
import { adminView, headTiles, type AdminCard, type CardTone } from './derive';
import { useSchoolAdminDashboard, useWhatsAppUsage } from './queries';
import { adminColors } from './theme';
import { AdminScreen, Panel } from './ui';

const TONE: Record<CardTone, string> = {
  primary: adminColors.violet,
  success: adminColors.green,
  danger: adminColors.red,
  warning: adminColors.amber,
  info: adminColors.blue,
};

const PROFILE = '/(admin)/school-profile' as Href;
const tabRoute = (tab: string) => `/(admin)/(tabs)/${tab}` as Href;

// Shortcuts appear only for screens the app has.
const MODULES: { label: string; icon: IconName; color: string; to: Href; feature?: FeatureCode }[] = [
  { label: 'Students', icon: 'users', color: adminColors.pink, to: tabRoute('students'), feature: 'STUDENTS' },
  { label: 'Fees', icon: 'credit-card', color: adminColors.green, to: tabRoute('fees'), feature: 'FEES' },
  { label: 'Employees', icon: 'user', color: adminColors.blue, to: tabRoute('staff'), feature: 'EMPLOYEES' },
  { label: 'Timetable', icon: 'grid', color: adminColors.blue, to: '/(admin)/timetable' as Href, feature: 'TIMETABLE' },
  { label: 'Tests', icon: 'edit', color: adminColors.pink, to: '/(admin)/tests' as Href, feature: 'ASSESSMENTS' },
  { label: 'Examinations', icon: 'award', color: adminColors.violet, to: '/(admin)/examinations' as Href, feature: 'EXAMINATIONS' },
  { label: 'Transport', icon: 'truck', color: adminColors.orange, to: '/(admin)/transport' as Href, feature: 'TRANSPORT' },
  { label: 'Inventory', icon: 'package', color: adminColors.blue, to: '/(admin)/inventory' as Href, feature: 'INVENTORY' },
  { label: 'Finance', icon: 'trending-up', color: adminColors.green, to: '/(admin)/finance' as Href, feature: 'FINANCE' },
  { label: 'Mark Attendance', icon: 'check-square', color: adminColors.green, to: '/(admin)/attendance' as Href, feature: 'ATTENDANCE' },
  { label: 'Attendance Report', icon: 'bar-chart-2', color: adminColors.violet, to: '/(admin)/attendance-report' as Href, feature: 'ATTENDANCE' },
  { label: 'Leave Requests', icon: 'calendar', color: adminColors.amber, to: '/(admin)/leaves' as Href, feature: 'LEAVE' },
  { label: 'Homework', icon: 'book-open', color: adminColors.violet, to: '/(admin)/homework' as Href, feature: 'HOMEWORK' },
  { label: 'Notices', icon: 'send', color: adminColors.pink, to: '/(admin)/notices' as Href, feature: 'NOTICES' },
  { label: 'My Notices', icon: 'bell', color: adminColors.violet, to: '/(admin)/my-notices' as Href, feature: 'NOTICES' },
  { label: 'Calendar', icon: 'calendar', color: adminColors.orange, to: '/(admin)/calendar' as Href, feature: 'CALENDAR' },
  { label: 'Live Dashboard', icon: 'map-pin', color: adminColors.red, to: '/(admin)/live' as Href, feature: 'LIVE_TRACKING' },
  { label: 'School Setup', icon: 'settings', color: adminColors.violet, to: '/(admin)/school-setup' as Href },
  { label: 'Fee Setup', icon: 'sliders', color: adminColors.green, to: '/(admin)/fee-setup' as Href, feature: 'FEE_SETUP' },
  { label: 'School Profile', icon: 'home', color: adminColors.violet, to: PROFILE },
];

function Bell() {
  const router = useRouter();
  const unread = useQuery({ queryKey: ['admin', 'unread'], queryFn: getUnreadCount }).data?.count ?? 0;
  return (
    <Pressable onPress={() => router.push('/(admin)/my-notices' as Href)} accessibilityRole="button" accessibilityLabel={unread ? `My notices, ${unread} unread` : 'My notices'} style={styles.bell}>
      <Icon name="bell" size={22} color={adminColors.onHeader} />
      {unread ? (
        <View style={styles.badge}>
          <Text variant="tab" color={adminColors.onHeader}>
            {unread > 9 ? '9+' : unread}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Header({ year }: { year: string | null }) {
  const open = useIsOpen();
  const { user } = useSession();
  const router = useRouter();
  const logo = user?.logoUrl ? `${env.apiBaseUrl}${user.logoUrl}` : null;
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <Pressable onPress={() => router.push(PROFILE)} accessibilityRole="button" accessibilityLabel="School profile" style={styles.logo}>
          <Text weight="bold" color={adminColors.primary}>
            {initials(user?.schoolName)}
          </Text>
          {logo ? <Image source={{ uri: logo }} style={styles.logoImage} resizeMode="contain" /> : null}
        </Pressable>
        <View style={styles.flex}>
          <Text variant="heading" color={adminColors.onHeader} numberOfLines={2} accessibilityRole="header">
            {user?.schoolName ?? 'Your school'}
          </Text>
          <Text variant="small" color={adminColors.onHeader}>
            {['School Admin', user?.schoolCode].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {open('NOTICES') ? <Bell /> : null}
      </View>
      {year ? (
        <View style={styles.year}>
          <Text variant="label" color={adminColors.onHeader}>
            Academic Year {year}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Figure({ card }: { card: AdminCard }) {
  return (
    <Panel style={[styles.figure, { borderLeftColor: TONE[card.tone] }]} accessible accessibilityLabel={`${card.label}: ${card.value}. ${card.note}`}>
      <Text variant="small" color={adminColors.muted}>
        {card.label}
      </Text>
      <Text variant={card.muted ? 'label' : 'title'} color={card.muted ? adminColors.muted : adminColors.ink}>
        {card.value}
      </Text>
      <Text variant="small" color={adminColors.muted}>
        {card.note}
      </Text>
    </Panel>
  );
}

function WhatsApp() {
  const usage = useWhatsAppUsage();
  const u = usage.data;
  // an extra on the dashboard: when it cannot be read it says so, without an error block of its own
  if (usage.isPending) return null;
  return (
    <Panel style={styles.whatsApp}>
      <Text variant="body" weight="bold" color={adminColors.ink} accessibilityRole="header">
        WhatsApp messages this month
      </Text>
      {u ? (
        <>
          {([['Sent', u.thisMonth.sent], ['Failed', u.thisMonth.failed]] as const).map(([label, count]) => (
            <View key={label} style={styles.line} accessible accessibilityLabel={`${label}: ${count}`}>
              <Text variant="small" color={adminColors.muted}>
                {label}
              </Text>
              <Text variant="label" color={adminColors.ink}>
                {count}
              </Text>
            </View>
          ))}
          {!u.sendingEnabled ? (
            <Text variant="small" color={adminColors.muted}>
              WhatsApp sending is switched off.
            </Text>
          ) : null}
        </>
      ) : (
        <Text variant="small" color={adminColors.muted}>
          The message counts could not be loaded.
        </Text>
      )}
    </Panel>
  );
}

/** The School Admin's home: the figures of the web dashboard (GET /api/Dashboard/school-admin) in the phone design. */
export function AdminHome() {
  const router = useRouter();
  const dashboard = useSchoolAdminDashboard();
  const whatsApp = useWhatsAppUsage();
  const open = useIsOpen();
  const d = dashboard.data;
  const view = d ? adminView(d, open) : null;
  const refresh = () => {
    void dashboard.refetch();
    void whatsApp.refetch();
  };

  return (
    <AdminScreen header={<Header year={d?.session?.name ?? null} />} onRefresh={refresh} refreshing={dashboard.isRefetching}>
      <QueryState loading={dashboard.isPending} error={dashboard.error} onRetry={refresh} skeletons={4}>
        {d && view ? (
          <>
            {view.emptyNote ? (
              <Panel>
                <Text variant="small">No students or staff have been added yet, so the figures below are zero. They fill in as you add students, employees and fees.</Text>
              </Panel>
            ) : null}
            {d.monthClamped && d.monthNote ? (
              <Panel>
                <Text variant="small">{d.monthNote}</Text>
              </Panel>
            ) : null}
            <View style={styles.tiles}>
              {headTiles(d, open).map((t) => {
                const tile = (
                  <Panel style={[styles.tile, { borderLeftColor: adminColors[t.color] }]}>
                    <Text variant="heading" weight="bold" color={adminColors.ink}>
                      {t.value}
                    </Text>
                    <Text variant="tab" color={adminColors.muted}>
                      {t.label}
                    </Text>
                  </Panel>
                );
                return t.tab ? (
                  <Pressable key={t.id} style={styles.cell} accessibilityRole="button" accessibilityLabel={`${t.label}: ${t.value}`} onPress={() => router.navigate(tabRoute(t.tab!))}>
                    {tile}
                  </Pressable>
                ) : (
                  <View key={t.id} style={styles.cell} accessible accessibilityLabel={`${t.label}: ${t.value}`}>
                    {tile}
                  </View>
                );
              })}
            </View>
          </>
        ) : null}
      </QueryState>

      {/* the modules do not depend on the figures: they stay usable when the dashboard cannot be read */}
      <Text variant="heading" weight="bold" color={adminColors.ink} accessibilityRole="header">
        All modules
      </Text>
      <Panel style={styles.grid}>
        {MODULES.filter((m) => !m.feature || open(m.feature)).map((m) => (
          <Pressable key={m.label} style={styles.module} accessibilityRole="button" accessibilityLabel={m.label} onPress={() => router.push(m.to)}>
            <View style={[styles.moduleIcon, { backgroundColor: m.color }]}>
              <Icon name={m.icon} size={24} color={adminColors.onHeader} />
            </View>
            <Text variant="tab" color={adminColors.ink} style={styles.moduleLabel}>
              {m.label}
            </Text>
          </Pressable>
        ))}
      </Panel>

      {view ? (
        <>
          {view.month.length ? <Section title="This month" cards={view.month} /> : null}
          {view.year.length ? <Section title="This academic year" cards={view.year} /> : null}
        </>
      ) : null}
      <WhatsApp />
    </AdminScreen>
  );
}

function Section({ title, cards }: { title: string; cards: AdminCard[] }) {
  return (
    <>
      <Text variant="heading" weight="bold" color={adminColors.ink} accessibilityRole="header">
        {title}
      </Text>
      {cards.map((c) => (
        <Figure key={c.id} card={c} />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 50, height: 50, borderRadius: 17, backgroundColor: adminColors.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  bell: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: 14, backgroundColor: adminColors.onHeaderTint, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: adminColors.red, alignItems: 'center', justifyContent: 'center' },
  logoImage: { ...StyleSheet.absoluteFill, backgroundColor: adminColors.surface },
  flex: { flex: 1, gap: 3 },
  year: { alignSelf: 'flex-start', paddingHorizontal: 13, paddingVertical: 7, borderRadius: 14, backgroundColor: adminColors.onHeaderTint },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5, rowGap: 10 },
  cell: { width: '50%', paddingHorizontal: 5 },
  tile: { flex: 1, borderLeftWidth: 5, gap: 3, paddingVertical: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6, paddingVertical: 16, rowGap: 16 },
  module: { width: '25%', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  moduleIcon: { width: 52, height: 52, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  moduleLabel: { textAlign: 'center' },
  figure: { borderLeftWidth: 5, gap: 2 },
  whatsApp: { gap: 4 },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: adminColors.divider },
});
