import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as money from '../../../api/adminMoney';
import type { Category, Entry, FinanceKind } from '../../../api/adminMoney';
import type { PickedFile } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { FileField } from '../../../components/FileField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Heading, OpenFile, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { Line, Pager, VoidAction } from './parts';
import { amountOf, newRequestId } from './rules';

const MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Online'].map((m) => ({ value: m, label: m }));

function EntryForm({ kind, entry, today, categories, done }: { kind: FinanceKind; entry: Entry | null; today: string; categories: Category[]; done: (warning?: string) => void }) {
  const [requestId] = useState(newRequestId); // the same id on a retry: the server records the entry once
  const [date, setDate] = useState(entry?.date.slice(0, 10) ?? today);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<string | null>(null);
  const [party, setParty] = useState('');
  const [vehicleId, setVehicleId] = useState(entry?.vehicleId ?? 0);
  const [description, setDescription] = useState(entry?.description ?? '');
  const [reference, setReference] = useState(entry?.reference ?? '');
  const [bill, setBill] = useState<PickedFile | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const vehicles = useLookup(['finance-vehicles'], money.getFinanceVehicles, kind === 'EXPENSE');

  const save = useAdminAction(async () => {
    const vehicle = vehicleId || null;
    if (entry) {
      await money.editEntry(kind, entry.entryId, { description: description.trim(), reference: reference.trim() || null, vehicleId: vehicle });
      if (bill) await money.attachBill(entry.entryId, bill);
      return undefined;
    }
    const saved = await money.addEntry(kind, { date, categoryId: categoryId!, amount: amountOf(amount)!, party: party.trim() || null, vehicleId: vehicle, description: description.trim(), paymentMode: mode!, reference: reference.trim() || null, requestId });
    if (!bill) return undefined;
    // the money is recorded: a failed file must not look like a failed entry
    try {
      await money.attachBill(saved.entryId, bill);
      return undefined;
    } catch {
      return 'The expense was saved, but the bill was not attached. Add it from the list.';
    }
  });

  function submit() {
    if (!entry && (categoryId === null || amountOf(amount) === null || !mode)) return setMissing('Choose a category and payment mode, and enter an amount above zero.');
    if (!description.trim()) return setMissing('Description is required.');
    setMissing(null);
    save.mutate(undefined, { onSuccess: done });
  }

  return (
    <Panel style={{ gap: 12 }}>
      {entry ? (
        <Muted>{entry.voucherNumber}: to change the amount, date, mode or category, void this entry and enter it again.</Muted>
      ) : (
        <>
          <DateField label="Date" value={date} initial={today} max={today} onChange={setDate} />
          <Select label="Category" value={categoryId} onChange={setCategoryId} options={categories.filter((c) => c.isActive).map((c) => ({ value: c.categoryId, label: c.categoryName }))} />
          <Input label="Amount (₹)" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} />
          <Select label="Payment mode" value={mode} onChange={setMode} options={MODES} />
          <Input label={kind === 'EXPENSE' ? 'Paid to (optional)' : 'Received from (optional)'} maxLength={200} value={party} onChangeText={setParty} />
        </>
      )}
      {kind === 'EXPENSE' && vehicles.data?.length ? (
        <Select label="Vehicle (optional)" value={vehicleId} onChange={setVehicleId} options={[{ value: 0, label: 'None' }, ...vehicles.data.map((v) => ({ value: v.vehicleId, label: `${v.vehicleLabel} (${v.registrationNumber})` }))]} />
      ) : null}
      <Input label="Description" multiline maxLength={1000} value={description} onChangeText={setDescription} />
      <Input label="Reference (optional)" maxLength={100} value={reference} onChangeText={setReference} />
      {kind === 'EXPENSE' ? <FileField label="Bill" value={bill} onChange={setBill} disabled={save.isPending} /> : null}
      <ErrorLine error={missing ?? save.error} />
      <Button title="Save" loading={save.isPending} onPress={submit} />
      <Button title="Cancel" variant="ghost" onPress={() => done()} />
    </Panel>
  );
}

function Categories({ kind, categories }: { kind: FinanceKind; categories: Category[] }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const save = useAdminAction(() => (editing === null ? money.addCategory(kind, name.trim()) : money.renameCategory(editing, name.trim())));
  const toggle = useAdminAction((v: { id: number; transport?: boolean }) => (v.transport ? money.toggleTransportCategory(v.id) : money.toggleCategory(v.id)));
  return (
    <>
      <Heading>Categories</Heading>
      <Panel style={{ gap: 10 }}>
        <Input label={editing === null ? 'New category' : 'Rename category'} maxLength={100} value={name} onChangeText={setName} />
        <ErrorLine error={save.error ?? toggle.error} />
        <Button
          title={editing === null ? 'Add category' : 'Save name'}
          variant="secondary"
          disabled={!name.trim()}
          loading={save.isPending}
          onPress={() =>
            save.mutate(undefined, {
              onSuccess: () => {
                setName('');
                setEditing(null);
              },
            })
          }
        />
      </Panel>
      {categories.map((c) => (
        <Panel key={c.categoryId} style={{ gap: 4 }}>
          <Line label={c.categoryName} value={c.isActive ? 'Active' : 'Inactive'} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
            <LinkButton
              title="Rename"
              onPress={() => {
                setEditing(c.categoryId);
                setName(c.categoryName);
              }}
            />
            <LinkButton title={c.isActive ? 'Deactivate' : 'Activate'} disabled={toggle.isPending} onPress={() => toggle.mutate({ id: c.categoryId })} />
          </View>
          {kind === 'EXPENSE' ? <Toggle label="Counts as a transport cost" value={!!c.isTransport} onChange={() => toggle.mutate({ id: c.categoryId, transport: true })} disabled={toggle.isPending} /> : null}
        </Panel>
      ))}
    </>
  );
}

export function AdminBook({ kind }: { kind: FinanceKind }) {
  const today = useSchoolAdminDashboard().data?.today;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<Entry | 'new' | 'categories' | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const close = useCallback((w?: string) => {
    setWarning(w ?? null);
    setForm(null);
  }, []);
  useCloseOnBack(form !== null, close);
  const categories = useLookup(['categories', kind], () => money.getCategories(kind));
  const list = useLookup(['entries', kind, search.trim(), page], () => money.getEntries(kind, { search: search.trim(), page, pageSize: 25 }));
  const removeBill = useAdminAction((v: { id: number; attachment: number }) => money.removeBill(v.id, v.attachment));
  const title = kind === 'EXPENSE' ? 'Expenses' : 'Other Income';

  return (
    <AppScreen header={<PageHeader back title={title} subtitle={list.data ? `Total ${inr(list.data.activeTotal)}` : null} />} onRefresh={form ? undefined : () => void list.refetch()}>
      {form === 'categories' ? (
        <>
          <Categories kind={kind} categories={categories.data ?? []} />
          <Button title="Done" variant="ghost" onPress={() => close()} />
        </>
      ) : form && today ? (
        <EntryForm kind={kind} entry={form === 'new' ? null : form} today={today} categories={categories.data ?? []} done={close} />
      ) : (
        <>
          <Button title={kind === 'EXPENSE' ? 'Add expense' : 'Add income'} icon="plus" disabled={!today} onPress={() => setForm('new')} />
          <Button title="Categories" variant="secondary" onPress={() => setForm('categories')} />
          <Input
            label="Search"
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
          />
          <ErrorLine error={warning ?? removeBill.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.items.length === 0 ? { title: 'No entries', icon: 'file-text' } : null}>
            {(list.data?.items ?? []).map((e) => (
              <Panel key={e.entryId} style={{ gap: 4 }}>
                <Line label={`${e.categoryName} · ${formatFull(e.date.slice(0, 10))}`} value={inr(e.amount)} />
                <Text variant="small">{e.description}</Text>
                <Muted>{[e.voucherNumber, e.paymentMode, e.party, e.vehicleName].filter(Boolean).join(' · ')}</Muted>
                {e.status === 'Voided' ? <Muted>Voided{e.voidReason ? `: ${e.voidReason}` : ''}</Muted> : null}
                {e.attachments.map((a) => (
                  <View key={a.attachmentId} style={{ flexDirection: 'row', gap: 20 }}>
                    <OpenFile title={`Open ${a.fileName}`} path={money.billPath(e.entryId, a.attachmentId)} fileName={a.fileName} />
                    {e.status === 'Active' ? <LinkButton title="Remove" color={palette.red} onPress={() => confirm('Remove this bill?', a.fileName, 'Remove', () => removeBill.mutate({ id: e.entryId, attachment: a.attachmentId }))} /> : null}
                  </View>
                ))}
                {e.status === 'Active' ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
                    <LinkButton title="Edit" onPress={() => setForm(e)} />
                    {e.canVoid ? <VoidAction what={`Voucher ${e.voucherNumber}`} run={(r) => money.voidEntry(kind, e.entryId, r)} /> : null}
                  </View>
                ) : null}
              </Panel>
            ))}
            {list.data ? <Pager page={page} size={25} total={list.data.totalCount} onPage={setPage} /> : null}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
