import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { getDashboard, type DashboardItem, type InvDashboard } from '../../../api/adminInventory';
import type { IconName } from '../../../components/Icon';
import { QueryState } from '../../../components/QueryState';
import { formatFull, formatShort } from '../../../lib/dates';
import { LinkButton, Muted } from '../daily/parts';
import { inr } from '../derive';
import { Line } from '../money/parts';
import { Heading, ListItem, useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, MenuRow, PageHeader, Panel } from '../../../components/look/ui';
import { movementLabel, qty, signed } from './rules';

const ITEMS: { title: string; subtitle: string; icon: IconName; route: string; manage?: boolean }[] = [
  { title: 'Items and categories', subtitle: 'What the store keeps', icon: 'package', route: 'inventory-items' },
  { title: 'Add stock', subtitle: 'Stock received', icon: 'plus-circle', route: 'inventory-stock', manage: true },
  { title: 'Issue and return', subtitle: 'To staff, students, departments', icon: 'send', route: 'inventory-issues', manage: true },
  { title: 'Adjustments', subtitle: 'Damage, loss, count corrections', icon: 'sliders', route: 'inventory-adjustments', manage: true },
  { title: 'Suppliers', subtitle: 'Who the school buys from', icon: 'truck', route: 'inventory-suppliers', manage: true },
];

const GUIDE = [
  'A quantity is never typed in or edited. It changes only when stock is received, issued, returned or adjusted, and every change is kept.',
  'A new item starts at 0. If you already hold some, record an Opening balance adjustment (once per item).',
  'A wrong stock-in is voided with a reason, then added again. It cannot be voided once its stock has been used.',
  'Damaged, lost or expired things are recorded as an adjustment.',
  'Returns: good items go back into stock; damaged ones are recorded but not added.',
  'An issue can be voided only while nothing has been returned.',
  'Nothing is deleted: items, categories and suppliers are deactivated.',
];

const show = (n: number | null) => (n === null ? 'Unavailable' : String(n));

function Alerts({ title, items, note }: { title: string; items: DashboardItem[] | null; note: (i: DashboardItem) => string }) {
  if (items !== null && !items.length) return null;
  return (
    <>
      <Heading>{title}</Heading>
      {items === null ? <Muted>Unavailable right now.</Muted> : items.map((i) => <ListItem key={i.itemId} title={i.itemName} lines={[note(i)]} />)}
    </>
  );
}

function Summary({ d }: { d: InvDashboard }) {
  return (
    <>
      <Panel style={{ gap: 6 }}>
        <Line label="Active items" value={show(d.totalActiveItems)} />
        <Line label="Stock value" value={d.totalStockValue === null ? 'Unavailable' : inr(d.totalStockValue)} strong />
        <Line label="Low stock" value={show(d.lowStockCount)} color={d.lowStockCount ? palette.orange : undefined} />
        <Line label={`Expiring in ${d.expiringSoonDays} days`} value={show(d.expiringSoonCount)} />
        <Line label="Expired (with stock)" value={show(d.expiredCount)} color={d.expiredCount ? palette.red : undefined} />
        <Line label="Issued, not yet returned" value={show(d.issuedNotReturnedCount)} />
        <Line label="Stock-ins, last 30 days" value={show(d.stockInsLast30Days)} />
        <Line label="Issues, last 30 days" value={show(d.issuesLast30Days)} />
      </Panel>
      <Alerts title="Low stock" items={d.lowStock} note={(i) => `${qty(i.currentQuantity)} of ${qty(i.minStockLevel)} ${i.unitCode}`} />
      <Alerts title="Expiring soon" items={d.expiringSoon} note={(i) => (i.expiryDate ? formatFull(i.expiryDate) : '')} />
      <Alerts title="Already expired" items={d.expired} note={(i) => (i.expiryDate ? formatFull(i.expiryDate) : '')} />
      {d.recentMovements?.length ? <Heading>Recent movements</Heading> : null}
      {d.recentMovements?.map((m) => (
        <ListItem key={m.movementId} title={m.itemName} lines={[`${formatShort(m.createdAt.slice(0, 10))} · ${movementLabel(m.movementType, m.reasonCode)}`]} right={`${signed(m.quantityChange)} ${m.unitCode}`} />
      ))}
    </>
  );
}

export function AdminInventoryMenu() {
  const router = useRouter();
  const dash = useLookup(['inv-dashboard'], getDashboard);
  const [guide, setGuide] = useState(false);
  const items = ITEMS.filter((i) => !i.manage || dash.data?.canManage !== false);
  return (
    <AppScreen header={<PageHeader back title="Inventory" subtitle="The school store" />} onRefresh={() => void dash.refetch()} refreshing={dash.isRefetching}>
      {items.map((i) => (
        <MenuRow key={i.route} title={i.title} subtitle={i.subtitle} icon={i.icon} color={palette.blue} onPress={() => router.push(`/(admin)/${i.route}` as Href)} />
      ))}
      <Heading>Summary</Heading>
      <QueryState loading={dash.isPending} error={dash.error} onRetry={() => void dash.refetch()}>
        {dash.data ? <Summary d={dash.data} /> : null}
      </QueryState>
      <LinkButton title={guide ? 'Hide the guide' : 'How stock works'} onPress={() => setGuide((g) => !g)} />
      {guide ? (
        <Panel style={{ gap: 8 }}>
          {GUIDE.map((g) => (
            <Muted key={g}>• {g}</Muted>
          ))}
        </Panel>
      ) : null}
    </AppScreen>
  );
}
