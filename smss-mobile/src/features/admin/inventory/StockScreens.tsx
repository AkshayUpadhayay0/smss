import { useCallback, useState } from 'react';
import * as api from '../../../api/adminInventory';
import type { Item } from '../../../api/adminInventory';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Pager, UnsureNote, unsure, VoidAction } from '../money/parts';
import { ListItem, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { ItemPicker } from './parts';
import { money, movementLabel, qty, quantity, REASONS, signed, signedAdjustment } from './rules';

// Neither write has an idempotency key: after an answer that never came, Save stays off and the list is what tells the truth.

function StockInForm({ today, done }: { today: string; done: () => void }) {
  const suppliers = useLookup(['inv-suppliers', 'active'], () => api.getSuppliers(false));
  const [item, setItem] = useState<Item | null>(null);
  const [amount, setAmount] = useState('');
  const [cost, setCost] = useState('');
  const [date, setDate] = useState(today);
  const [supplierId, setSupplier] = useState(0);
  const [bill, setBill] = useState('');
  const [expiry, setExpiry] = useState<string | null>(null);
  const [remarks, setRemarks] = useState('');
  const n = quantity(amount);
  const unitCost = money(cost);
  const save = useAdminAction(() =>
    api.createStockIn({ itemId: item!.itemId, supplierId: supplierId || null, quantity: n!, unitCost: unitCost!, receivedDate: date, billNumber: bill.trim() || null, expiryDate: expiry, remarks: remarks.trim() || null }),
  );
  return (
    <>
      <ItemPicker
        value={item}
        onChange={(i) => {
          setItem(i);
          if (i && !cost) setCost(String(i.purchasePrice));
        }}
      />
      <Panel style={{ gap: 12 }}>
        <Input label="Quantity received" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} hint={item && n ? `After this: ${qty(item.currentQuantity + n)} ${item.unitCode}` : undefined} />
        <Input label="Unit cost (₹)" keyboardType="decimal-pad" value={cost} onChangeText={setCost} />
        <DateField label="Received on" value={date} onChange={setDate} max={today} initial={today} />
        <Select label="Supplier" value={supplierId} onChange={setSupplier} options={[{ value: 0, label: 'No supplier' }, ...(suppliers.data?.items ?? []).filter((s) => s.isActive).map((s) => ({ value: s.supplierId, label: s.supplierName }))]} />
        <Input label="Bill / invoice number (optional)" maxLength={50} value={bill} onChangeText={setBill} />
        <DateField label="Expiry date (optional)" value={expiry} onChange={setExpiry} initial={date} hint="Replaces the item's expiry." />
        {expiry ? <LinkButton title="Clear expiry date" onPress={() => setExpiry(null)} /> : null}
        <Input label="Remarks (optional)" multiline maxLength={500} value={remarks} onChangeText={setRemarks} />
        {expiry && expiry <= date ? <ErrorLine error="The expiry date must be after the received date." /> : null}
        <ErrorLine error={save.error} />
        {unsure(save.error) ? <UnsureNote what="the stock-in list" /> : null}
        <Button title="Add stock" disabled={!item || n === null || unitCost === null || (!!expiry && expiry <= date) || unsure(save.error)} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
        <Button title="Close" variant="ghost" onPress={done} />
      </Panel>
    </>
  );
}

export function AdminStockIns() {
  const today = useSchoolAdminDashboard().data?.today;
  const [adding, setAdding] = useState(false);
  const [voided, setVoided] = useState(false);
  const [page, setPage] = useState(1);
  useCloseOnBack(adding, useCallback(() => setAdding(false), []));
  const list = useLookup(['inv-stockins', String(voided), page], () => api.getStockIns({ includeVoided: voided, page, pageSize: 20 }));
  return (
    <AppScreen header={<PageHeader back title="Add stock" subtitle="Stock received" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {adding && today ? (
        <StockInForm today={today} done={() => setAdding(false)} />
      ) : (
        <>
          {list.data?.canManage ? <Button title="Add stock" icon="plus" onPress={() => setAdding(true)} /> : null}
          <Toggle
            label="Show voided entries"
            value={voided}
            onChange={(v) => {
              setVoided(v);
              setPage(1);
            }}
          />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.items.length ? null : { title: 'No stock has been added yet.' }}>
            {list.data?.items.map((s) => (
              <Panel key={s.stockInId} style={{ gap: 4 }}>
                <ListItem
                  title={s.itemName}
                  lines={[
                    `${formatFull(s.receivedDate)} · ${s.supplierName ?? 'No supplier'}${s.billNumber ? ` · Bill ${s.billNumber}` : ''}`,
                    `${qty(s.quantity)} ${s.unitCode} at ${inr(s.unitCost)} = ${inr(s.totalCost)}`,
                    s.remarks,
                    s.status === 'Voided' && `Voided: ${s.voidReason ?? ''}`,
                  ]}
                />
                {s.status === 'Active' && list.data.canManage ? <VoidAction what={`${qty(s.quantity)} ${s.unitCode} of ${s.itemName}`} run={(reason) => api.voidStockIn(s.stockInId, reason)} /> : null}
              </Panel>
            ))}
            <Pager page={page} size={20} total={list.data?.totalCount ?? 0} onPage={setPage} />
          </QueryState>
          <Muted>A wrong entry is never edited or deleted: void it and add the correct one.</Muted>
        </>
      )}
    </AppScreen>
  );
}

function AdjustmentForm({ done }: { done: () => void }) {
  const reasons = useLookup(['inv-reasons'], api.getReasons);
  const [item, setItem] = useState<Item | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const n = quantity(amount);
  const change = reason && n !== null ? signedAdjustment(reason, n, direction) : null;
  const after = item && change !== null ? item.currentQuantity + change : null;
  const save = useAdminAction(() => api.createAdjustment({ itemId: item!.itemId, reasonCode: reason!, quantityChange: change!, remarks: remarks.trim() }));
  return (
    <>
      <ItemPicker value={item} onChange={setItem} />
      <Panel style={{ gap: 12 }}>
        <Select label="Reason" value={reason} onChange={setReason} options={(reasons.data ?? []).map((r) => ({ value: r.code, label: r.label }))} />
        <ErrorLine error={reasons.error} />
        {reason === 'CORRECTION' ? (
          <Select label="The count is" value={direction} onChange={setDirection} options={[{ value: 'IN', label: 'Higher than the system: add' }, { value: 'OUT', label: 'Lower than the system: remove' }]} />
        ) : null}
        <Input label="Quantity" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
        {item && change !== null && after !== null ? (
          <Muted>
            {qty(item.currentQuantity)} {item.unitCode} now, {signed(change)}, {after < 0 ? 'NOT ENOUGH STOCK' : `${qty(after)} after`}
          </Muted>
        ) : null}
        <Input label="Remarks" hint="What happened?" multiline maxLength={500} value={remarks} onChangeText={setRemarks} />
        <ErrorLine error={save.error} />
        {unsure(save.error) ? <UnsureNote what="the adjustment list" /> : null}
        <Button
          title="Record adjustment"
          disabled={!item || change === null || !remarks.trim() || unsure(save.error)}
          loading={save.isPending}
          onPress={() => confirm('Record this adjustment?', `${item!.itemName}: ${signed(change!)} ${item!.unitCode}. It cannot be edited or deleted later.`, 'Record', () => save.mutate(undefined, { onSuccess: done }))}
        />
        <Button title="Close" variant="ghost" onPress={done} />
      </Panel>
    </>
  );
}

export function AdminAdjustments() {
  const [adding, setAdding] = useState(false);
  const [reason, setReason] = useState('');
  const [page, setPage] = useState(1);
  useCloseOnBack(adding, useCallback(() => setAdding(false), []));
  const list = useLookup(['inv-adjustments', reason, page], () => api.getAdjustments({ reasonCode: reason || undefined, page, pageSize: 20 }));
  return (
    <AppScreen header={<PageHeader back title="Adjustments" subtitle="Damage, loss and count corrections" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {adding ? (
        <AdjustmentForm done={() => setAdding(false)} />
      ) : (
        <>
          {list.data?.canManage ? <Button title="New adjustment" icon="plus" onPress={() => setAdding(true)} /> : null}
          <Select
            label="Reason"
            value={reason}
            onChange={(v) => {
              setReason(v);
              setPage(1);
            }}
            options={[{ value: '', label: 'All reasons' }, ...Object.entries(REASONS).map(([value, label]) => ({ value, label }))]}
          />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.items.length ? null : { title: 'No adjustments yet.' }}>
            {list.data?.items.map((m) => (
              <ListItem
                key={m.movementId}
                title={m.itemName}
                lines={[`${formatFull(m.createdAt.slice(0, 10))} · ${movementLabel(m.movementType, m.reasonCode)}`, m.remarks, `Balance ${qty(m.quantityAfter)} ${m.unitCode}${m.createdByName ? ` · ${m.createdByName}` : ''}`]}
                right={`${signed(m.quantityChange)} ${m.unitCode}`}
              />
            ))}
            <Pager page={page} size={20} total={list.data?.totalCount ?? 0} onPage={setPage} />
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
