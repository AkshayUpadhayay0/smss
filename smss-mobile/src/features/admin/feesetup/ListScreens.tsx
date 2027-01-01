import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminFeeSetup';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Segmented } from '../../../components/Segmented';
import { Select } from '../../../components/Select';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { ListItem, useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { CODE, concessionValue, concessionValueError, rateError } from './rules';

const codeError = (c: string) => (c && !CODE.test(c.trim()) ? 'Use only letters, numbers, hyphen and underscore' : null);

function ConcessionForm({ item, done }: { item: api.Concession | null; done: () => void }) {
  const [name, setName] = useState(item?.concessionName ?? '');
  const [code, setCode] = useState(item?.concessionCode ?? '');
  const [type, setType] = useState<api.ConcessionType>(item?.concessionType ?? 'PERCENTAGE');
  const [value, setValue] = useState(item ? String(item.value) : '');
  const [feeType, setFeeType] = useState<number>(item?.applicableFeeTypeId ?? 0);
  const types = useLookup(['setup-fee-types'], api.getFeeTypes);
  const save = useAdminAction(() => api.saveConcession(item?.concessionId ?? null, { concessionName: name.trim(), concessionCode: code.trim(), concessionType: type, value: Number(value), applicableFeeTypeId: feeType || null }));
  const wrong = concessionValueError(type, value);
  useCloseOnBack(true, done);
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Concession name" maxLength={100} value={name} onChangeText={setName} />
      <Input label="Concession code" maxLength={30} autoCapitalize="characters" value={code} onChangeText={setCode} error={codeError(code)} />
      <Segmented options={[{ value: 'PERCENTAGE', label: 'Percentage' }, { value: 'FIXED', label: 'Fixed amount' }]} value={type} onChange={setType} />
      <Input label={type === 'PERCENTAGE' ? 'Value (%)' : 'Value (₹)'} keyboardType="numeric" value={value} onChangeText={setValue} error={value ? wrong : null} />
      <Select
        label="Applies to"
        value={feeType}
        onChange={setFeeType}
        options={[
          { value: 0, label: 'All fee heads' },
          ...(types.data ?? []).filter((t) => t.isActive || t.feeTypeId === item?.applicableFeeTypeId).map((t) => ({ value: t.feeTypeId, label: t.feeTypeName })),
        ]}
      />
      <ErrorLine error={types.error ?? save.error} />
      <Button title={item ? 'Save' : 'Add concession'} disabled={!name.trim() || !code.trim() || !!codeError(code) || !!wrong} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function TaxForm({ item, done }: { item: api.Tax | null; done: () => void }) {
  const [name, setName] = useState(item?.taxName ?? '');
  const [code, setCode] = useState(item?.taxCode ?? '');
  const [rate, setRate] = useState(item ? String(item.ratePercent) : '');
  const [description, setDescription] = useState(item?.description ?? '');
  const save = useAdminAction(() => api.saveTax(item?.taxTypeId ?? null, { taxName: name.trim(), taxCode: code.trim(), ratePercent: Number(rate), description: description.trim() || null }));
  const wrong = rateError(rate);
  useCloseOnBack(true, done);
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Tax name" maxLength={100} value={name} onChangeText={setName} />
      <Input label="Tax code" maxLength={30} autoCapitalize="characters" value={code} onChangeText={setCode} error={codeError(code)} />
      <Input label="Rate (%)" keyboardType="numeric" value={rate} onChangeText={setRate} error={rate ? wrong : null} />
      {item ? <Muted>A new rate applies only to payments taken from now on.</Muted> : null}
      <Input label="Description (optional)" maxLength={500} multiline value={description} onChangeText={setDescription} />
      <ErrorLine error={save.error} />
      <Button title={item ? 'Save' : 'Add tax type'} disabled={!name.trim() || !code.trim() || !!codeError(code) || !!wrong} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function Toggle({ what, name, active, run }: { what: string; name: string; active: boolean; run: () => void }) {
  return (
    <LinkButton
      title={active ? 'Deactivate' : 'Activate'}
      color={active ? palette.red : undefined}
      onPress={() => confirm(`${active ? 'Deactivate' : 'Activate'} ${what}?`, `"${name}" will be marked ${active ? 'Inactive. Nothing is deleted.' : 'Active again.'}`, active ? 'Deactivate' : 'Activate', run)}
    />
  );
}

export function AdminConcessions() {
  const list = useLookup(['setup-concessions'], api.getAllConcessions);
  const [editing, setEditing] = useState<api.Concession | 'new' | null>(null);
  const toggle = useAdminAction(api.toggleConcession);
  return (
    <AppScreen header={<PageHeader back title="Concessions" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {editing ? (
        <ConcessionForm item={editing === 'new' ? null : editing} done={() => setEditing(null)} />
      ) : (
        <>
          <Button title="Add concession" icon="plus" onPress={() => setEditing('new')} />
          <ErrorLine error={toggle.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
            {list.data?.length ? null : <Muted>No concessions yet.</Muted>}
            {list.data?.map((c) => (
              <View key={c.concessionId}>
                <ListItem title={c.concessionName} lines={[`${c.concessionCode} · ${c.applicableFeeTypeName ?? 'All fee heads'}`, !c.isActive && 'Inactive']} right={concessionValue(c.concessionType, c.value)} onPress={() => setEditing(c)} />
                <Toggle what="fee concession" name={c.concessionName} active={c.isActive} run={() => toggle.mutate(c.concessionId)} />
              </View>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}

export function AdminTaxTypes() {
  const list = useLookup(['setup-taxes'], api.getAllTaxTypes);
  const [editing, setEditing] = useState<api.Tax | 'new' | null>(null);
  const toggle = useAdminAction((t: api.Tax) => api.setTaxActive(t.taxTypeId, !t.isActive));
  return (
    <AppScreen header={<PageHeader back title="Tax types" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {editing ? (
        <TaxForm item={editing === 'new' ? null : editing} done={() => setEditing(null)} />
      ) : (
        <>
          <Button title="Add tax type" icon="plus" onPress={() => setEditing('new')} />
          <ErrorLine error={toggle.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
            {list.data?.length ? null : <Muted>No tax types yet.</Muted>}
            {list.data?.map((t) => (
              <View key={t.taxTypeId}>
                <ListItem title={t.taxName} lines={[t.taxCode, t.description, !t.isActive && 'Inactive']} right={`${t.ratePercent}%`} onPress={() => setEditing(t)} />
                <Toggle what="tax type" name={t.taxName} active={t.isActive} run={() => toggle.mutate(t)} />
              </View>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
