import { useCallback, useState } from 'react';
import * as api from '../../../api/adminInventory';
import type { Issue, Item, RecipientType } from '../../../api/adminInventory';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Pager, UnsureNote, unsure, VoidAction } from '../money/parts';
import { ListItem, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { ItemPicker } from './parts';
import { qty, quantity, returnLines } from './rules';

const TYPES = [
  { value: 'STAFF' as const, label: 'Staff' },
  { value: 'STUDENT' as const, label: 'Student' },
  { value: 'DEPARTMENT' as const, label: 'Department' },
];
const STATUSES = ['Outstanding', 'Partially Returned', 'Returned', 'Voided'];

interface Draft { id: number; item: Item | null; amount: string }

/** Every line is issued or none: if one is short the server says which. */
function IssueForm({ today, done }: { today: string; done: () => void }) {
  const [type, setType] = useState<RecipientType>('STAFF');
  const [search, setSearch] = useState('');
  const [recipientId, setRecipient] = useState<string | null>(null);
  const [date, setDate] = useState(today);
  const [purpose, setPurpose] = useState('');
  const [lines, setLines] = useState<Draft[]>([{ id: 1, item: null, amount: '' }]);
  const people = useLookup(['inv-recipients', type, search.trim()], () => api.getRecipients(type, search.trim()));
  const change = (id: number, part: Partial<Draft>) => setLines((l) => l.map((x) => (x.id === id ? { ...x, ...part } : x)));
  const short = (l: Draft) => !!l.item && quantity(l.amount) !== null && Number(l.amount) > l.item.currentQuantity;
  const ready = !!recipientId && lines.every((l) => l.item && quantity(l.amount) !== null && !short(l));
  const save = useAdminAction(() =>
    api.createIssue({ recipientType: type, recipientId: recipientId!, issueDate: date, purpose: purpose.trim() || null, lines: lines.map((l) => ({ itemId: l.item!.itemId, quantity: Number(l.amount) })) }),
  );
  return (
    <>
      <Panel style={{ gap: 12 }}>
        <Select
          label="Issue to"
          value={type}
          options={TYPES}
          onChange={(t) => {
            setType(t);
            setRecipient(null);
            setSearch('');
          }}
        />
        <Input
          label="Find by name or id"
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setRecipient(null);
          }}
        />
        <Select label="Recipient" value={recipientId} onChange={setRecipient} options={(people.data ?? []).map((r) => ({ value: r.id, label: r.detail ? `${r.name} (${r.detail})` : r.name }))} emptyText="Nobody found." />
        <ErrorLine error={people.error} />
        <DateField label="Issue date" value={date} onChange={setDate} max={today} initial={today} />
        <Input label="Purpose (optional)" multiline maxLength={1000} value={purpose} onChangeText={setPurpose} />
      </Panel>
      {lines.map((l, i) => (
        <Panel key={l.id} style={{ gap: 10 }}>
          <Text variant="label" weight="bold">
            Item {i + 1}
          </Text>
          <ItemPicker value={l.item} onChange={(item) => change(l.id, { item })} exclude={lines.map((x) => x.item?.itemId ?? 0)} />
          <Input
            label={l.item ? `Quantity (${qty(l.item.currentQuantity)} ${l.item.unitCode} in stock)` : 'Quantity'}
            keyboardType="decimal-pad"
            value={l.amount}
            onChangeText={(amount) => change(l.id, { amount })}
            error={short(l) ? 'Not enough in stock.' : null}
          />
          {lines.length > 1 ? <LinkButton title="Remove this item" onPress={() => setLines((all) => all.filter((x) => x.id !== l.id))} /> : null}
        </Panel>
      ))}
      <Button title="Add another item" variant="secondary" icon="plus" onPress={() => setLines((all) => [...all, { id: Math.max(...all.map((x) => x.id)) + 1, item: null, amount: '' }])} />
      <ErrorLine error={save.error} />
      {unsure(save.error) ? <UnsureNote what="the issue list" /> : null}
      <Button title="Issue" disabled={!ready || unsure(save.error)} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Close" variant="ghost" onPress={done} />
    </>
  );
}

function ReturnForm({ issue, today }: { issue: Issue; today: string }) {
  const open = issue.lines.filter((l) => l.outstandingQuantity > 0);
  const [date, setDate] = useState(today);
  const [typed, setTyped] = useState<Record<number, { text: string; condition: 'GOOD' | 'DAMAGED' }>>({});
  const entry = (id: number) => typed[id] ?? { text: '', condition: 'GOOD' as const };
  const { problem, lines } = returnLines(open.map((l) => ({ issueLineId: l.issueLineId, itemName: l.itemName, outstanding: l.outstandingQuantity, ...entry(l.issueLineId) })));
  const save = useAdminAction(async () => {
    await api.returnIssue(issue.issueId, { returnDate: date, lines });
    setTyped({});
  });
  const started = Object.values(typed).some((t) => t.text.trim() !== '');
  return (
    <Panel style={{ gap: 12 }}>
      <Text variant="body" weight="bold">
        Record a return
      </Text>
      <DateField label="Returned on" value={date} onChange={setDate} min={issue.issueDate} max={today} initial={today} />
      {open.map((l) => (
        <Panel key={l.issueLineId} style={{ gap: 8 }}>
          <Input
            label={`${l.itemName}: back (up to ${qty(l.outstandingQuantity)} ${l.unitCode})`}
            keyboardType="decimal-pad"
            value={entry(l.issueLineId).text}
            onChangeText={(text) => setTyped((t) => ({ ...t, [l.issueLineId]: { ...entry(l.issueLineId), text } }))}
          />
          <Select
            label={`Condition of ${l.itemName}`}
            value={entry(l.issueLineId).condition}
            onChange={(condition) => setTyped((t) => ({ ...t, [l.issueLineId]: { ...entry(l.issueLineId), condition } }))}
            options={[{ value: 'GOOD', label: 'Good: back in stock' }, { value: 'DAMAGED', label: 'Damaged: not added to stock' }]}
          />
        </Panel>
      ))}
      {started && problem ? <ErrorLine error={problem} /> : null}
      <ErrorLine error={save.error} />
      {unsure(save.error) ? <UnsureNote what="this issue" /> : null}
      <Button title="Record return" disabled={!!problem || unsure(save.error)} loading={save.isPending} onPress={() => confirm('Record this return?', 'It cannot be undone.', 'Record', () => save.mutate(undefined))} />
    </Panel>
  );
}

function IssueDetail({ id, canManage, today, close }: { id: number; canManage: boolean; today?: string; close: () => void }) {
  const q = useLookup(['inv-issue', id], () => api.getIssue(id));
  const i = q.data;
  return (
    <>
      <QueryState loading={q.isPending} error={q.error} onRetry={() => void q.refetch()}>
        {i ? (
          <>
            <Panel style={{ gap: 4 }}>
              <Text variant="heading" weight="bold">
                {i.issueNumber}
              </Text>
              <Muted>
                {i.status} · to {i.recipientName}
              </Muted>
              <Muted>
                {formatFull(i.issueDate)}
                {i.issuedByName ? ` · by ${i.issuedByName}` : ''}
              </Muted>
              {i.purpose ? <Muted>{i.purpose}</Muted> : null}
              {i.status === 'Voided' ? <Muted>Voided: {i.voidReason}</Muted> : null}
            </Panel>
            {i.lines.map((l) => (
              <ListItem
                key={l.issueLineId}
                title={l.itemName}
                lines={[
                  `Issued ${qty(l.quantity)} · returned ${qty(l.returnedQuantity)} · outstanding ${qty(l.outstandingQuantity)} ${l.unitCode}`,
                  ...l.returns.map((r) => `↩ ${qty(r.quantity)} on ${formatFull(r.returnDate)}, ${r.condition === 'GOOD' ? 'good' : 'damaged (not added to stock)'}`),
                ]}
              />
            ))}
            {canManage && today && i.status !== 'Voided' && i.status !== 'Returned' ? <ReturnForm issue={i} today={today} /> : null}
            {canManage && i.status === 'Outstanding' ? <VoidAction title="Void issue" what={`${i.issueNumber} (the items go back into stock)`} run={(reason) => api.voidIssue(i.issueId, reason)} /> : null}
          </>
        ) : null}
      </QueryState>
      <Button title="Back to issues" variant="ghost" onPress={close} />
    </>
  );
}

export function AdminIssues() {
  const today = useSchoolAdminDashboard().data?.today;
  const [creating, setCreating] = useState(false);
  const [openId, setOpen] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const close = useCallback(() => {
    setCreating(false);
    setOpen(null);
  }, []);
  useCloseOnBack(creating || openId !== null, close);
  const list = useLookup(['inv-issues', search.trim(), status, type, page], () => api.getIssues({ search: search.trim(), status, recipientType: type, page, pageSize: 20 }));
  const filter = (set: (v: string) => void) => (v: string) => {
    set(v);
    setPage(1);
  };
  return (
    <AppScreen header={<PageHeader back title="Issue and return" subtitle="Items handed out" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {creating && today ? (
        <IssueForm today={today} done={close} />
      ) : openId !== null ? (
        <IssueDetail id={openId} canManage={!!list.data?.canManage} today={today} close={close} />
      ) : (
        <>
          {list.data?.canManage ? <Button title="Issue items" icon="plus" onPress={() => setCreating(true)} /> : null}
          <Input label="Issue number" placeholder="e.g. ISS-2026-0001" value={search} onChangeText={filter(setSearch)} />
          <Select label="Status" value={status} onChange={filter(setStatus)} options={[{ value: '', label: 'All statuses' }, ...STATUSES.map((s) => ({ value: s, label: s }))]} />
          <Select label="Issued to" value={type} onChange={filter(setType)} options={[{ value: '', label: 'Everyone' }, ...TYPES]} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.items.length ? null : { title: 'No issues to show.' }}>
            {list.data?.items.map((i) => (
              <ListItem key={i.issueId} title={i.recipientName} lines={[`${i.issueNumber} · ${formatFull(i.issueDate)}`, `${i.status} · ${qty(i.returnedQuantity)} of ${qty(i.totalQuantity)} returned`]} onPress={() => setOpen(i.issueId)} />
            ))}
            <Pager page={page} size={20} total={list.data?.totalCount ?? 0} onPage={setPage} />
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
