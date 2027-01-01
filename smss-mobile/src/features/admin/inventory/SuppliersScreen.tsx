import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminInventory';
import type { Supplier } from '../../../api/adminInventory';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { ListItem, useLookup } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { supplierProblem } from './rules';

function SupplierForm({ supplier, done }: { supplier: Supplier | null; done: () => void }) {
  const [name, setName] = useState(supplier?.supplierName ?? '');
  const [contact, setContact] = useState(supplier?.contactPerson ?? '');
  const [mobile, setMobile] = useState(supplier?.mobile ?? '');
  const [email, setEmail] = useState(supplier?.email ?? '');
  const [gstin, setGstin] = useState(supplier?.gstin ?? '');
  const [pan, setPan] = useState(supplier?.pan ?? '');
  const [address, setAddress] = useState(supplier?.address ?? '');
  const problem = supplierProblem({ name, mobile, email, gstin, pan });
  const blank = (s: string) => s.trim() || null;
  const save = useAdminAction(() =>
    api.saveSupplier(supplier?.supplierId ?? null, {
      supplierName: name.trim(), contactPerson: blank(contact), mobile: blank(mobile), email: blank(email), address: blank(address), gstin: blank(gstin)?.toUpperCase() ?? null, pan: blank(pan)?.toUpperCase() ?? null,
    }),
  );
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Supplier name" maxLength={150} value={name} onChangeText={setName} />
      <Input label="Contact person (optional)" maxLength={100} value={contact} onChangeText={setContact} />
      <Input label="Mobile (optional)" keyboardType="phone-pad" maxLength={20} value={mobile} onChangeText={setMobile} />
      <Input label="Email (optional)" keyboardType="email-address" autoCapitalize="none" maxLength={150} value={email} onChangeText={setEmail} />
      <Input label="GSTIN (optional)" autoCapitalize="characters" maxLength={15} value={gstin} onChangeText={setGstin} />
      <Input label="PAN (optional)" autoCapitalize="characters" maxLength={10} value={pan} onChangeText={setPan} />
      <Input label="Address (optional)" multiline maxLength={1000} value={address} onChangeText={setAddress} />
      <ErrorLine error={save.error} />
      {problem && name ? <Muted>{problem}</Muted> : null}
      <Button title={supplier ? 'Save supplier' : 'Create supplier'} disabled={!!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminSuppliers() {
  const [form, setForm] = useState<{ supplier: Supplier | null } | null>(null);
  const [search, setSearch] = useState('');
  useCloseOnBack(!!form, useCallback(() => setForm(null), []));
  const list = useLookup(['inv-suppliers', 'all'], () => api.getSuppliers(true));
  const toggle = useAdminAction((id: number) => api.toggleSupplier(id));
  const q = search.trim().toLowerCase();
  const rows = (list.data?.items ?? []).filter((s) => !q || [s.supplierName, s.contactPerson, s.mobile, s.email, s.gstin].some((v) => v?.toLowerCase().includes(q)));
  return (
    <AppScreen header={<PageHeader back title="Suppliers" subtitle="Who the school buys from" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {form ? (
        <SupplierForm supplier={form.supplier} done={() => setForm(null)} />
      ) : (
        <>
          {list.data?.canManage ? <Button title="Add supplier" icon="plus" onPress={() => setForm({ supplier: null })} /> : null}
          <Input label="Search" placeholder="Name, contact, mobile, email or GSTIN" value={search} onChangeText={setSearch} />
          <ErrorLine error={toggle.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={rows.length ? null : { title: q ? 'Nothing matches.' : 'No suppliers yet.' }}>
            {rows.map((s) => (
              <View key={s.supplierId} style={{ gap: 2 }}>
                <ListItem title={s.supplierName} lines={[[s.contactPerson, s.mobile].filter(Boolean).join(' · '), s.email, s.gstin && `GSTIN ${s.gstin}`, !s.isActive && 'Inactive']} />
                {list.data?.canManage ? (
                  <View style={{ flexDirection: 'row', gap: 18 }}>
                    <LinkButton title="Edit" onPress={() => setForm({ supplier: s })} />
                    <LinkButton
                      title={s.isActive ? 'Deactivate' : 'Activate'}
                      disabled={toggle.isPending}
                      onPress={() => confirm(`${s.isActive ? 'Deactivate' : 'Activate'} ${s.supplierName}?`, 'Nothing is deleted.', s.isActive ? 'Deactivate' : 'Activate', () => toggle.mutate(s.supplierId))}
                    />
                  </View>
                ) : null}
              </View>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
