import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { ListItem, Toggle, useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';

export interface LookupConfig { path: string; title: string; singular: string; idKey: string; nameKey: string; codeKey?: string; codeRequired?: boolean; codeMax?: number; optional?: boolean }

export const LOOKUPS = {
  subjects: { path: 'Subjects', title: 'Subjects', singular: 'subject', idKey: 'subjectId', nameKey: 'subjectName', codeKey: 'subjectCode' },
  departments: { path: 'EmployeeDepartments', title: 'Departments', singular: 'department', idKey: 'departmentId', nameKey: 'departmentName' },
  designations: { path: 'EmployeeDesignations', title: 'Designations', singular: 'designation', idKey: 'designationId', nameKey: 'designationName' },
  feeTypes: { path: 'FeeType', title: 'Fee types', singular: 'fee type', idKey: 'feeTypeId', nameKey: 'feeTypeName', codeKey: 'feeTypeCode', codeRequired: true, codeMax: 30, optional: true },
} satisfies Record<string, LookupConfig>;

function Form({ config, item, done }: { config: LookupConfig; item: api.LookupItem | null; done: () => void }) {
  const [name, setName] = useState(String(item?.[config.nameKey] ?? ''));
  const [code, setCode] = useState(config.codeKey ? String(item?.[config.codeKey] ?? '') : '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [isOptional, setOptional] = useState(item?.isOptional === true);
  const save = useAdminAction(() =>
    api.saveLookup(config.path, item ? Number(item[config.idKey]) : null, {
      [config.nameKey]: name.trim(),
      description: description.trim() || null,
      ...(config.codeKey ? { [config.codeKey]: code.trim() || null } : {}),
      ...(config.optional ? { isOptional } : {}),
    }),
  );
  useCloseOnBack(true, done);
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Name" maxLength={100} value={name} onChangeText={setName} editable={!item?.isProtected} hint={item?.isProtected ? 'This name is used by the Drivers page and cannot be changed.' : undefined} />
      {config.codeKey ? <Input label={config.codeRequired ? 'Code' : 'Code (optional)'} maxLength={config.codeMax ?? 20} autoCapitalize="characters" value={code} onChangeText={setCode} /> : null}
      <Input label="Description (optional)" maxLength={250} multiline value={description} onChangeText={setDescription} />
      {config.optional ? <Toggle label="Optional fee (chosen per student at admission)" value={isOptional} onChange={setOptional} /> : null}
      <ErrorLine error={save.error} />
      <Button title={item ? 'Save' : `Add ${config.singular}`} disabled={!name.trim() || (!!config.codeRequired && !code.trim())} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminLookup({ config }: { config: LookupConfig }) {
  const list = useLookup(['setup-lookup', config.path], () => api.getLookup(config.path));
  const [editing, setEditing] = useState<api.LookupItem | 'new' | null>(null);
  const [search, setSearch] = useState('');
  const toggle = useAdminAction((id: number) => api.toggleLookup(config.path, id));
  const q = search.trim().toLowerCase();
  const rows = (list.data ?? [])
    .filter((i) => !q || [i[config.nameKey], config.codeKey ? i[config.codeKey] : '', i.description].some((v) => String(v ?? '').toLowerCase().includes(q)))
    .sort((a, b) => String(a[config.nameKey]).localeCompare(String(b[config.nameKey]), undefined, { numeric: true }));
  return (
    <AppScreen header={<PageHeader back title={config.title} />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {editing ? (
        <Form config={config} item={editing === 'new' ? null : editing} done={() => setEditing(null)} />
      ) : (
        <>
          <Button title={`Add ${config.singular}`} icon="plus" onPress={() => setEditing('new')} />
          <Input label="Search" value={search} onChangeText={setSearch} />
          <ErrorLine error={toggle.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
            {rows.length ? null : <Muted>{q ? 'Nothing matches your search.' : 'Nothing yet. Add your first one.'}</Muted>}
            {rows.map((i) => {
              const id = Number(i[config.idKey]);
              const name = String(i[config.nameKey]);
              const active = i.statusName === 'Active';
              return (
                <View key={id}>
                  <ListItem
                    title={name}
                    lines={[config.codeKey ? String(i[config.codeKey] ?? '') : '', i.description, config.optional && (i.isOptional ? 'Optional fee' : 'Applies to everyone')]}
                    right={active ? null : 'Inactive'}
                    onPress={() => setEditing(i)}
                  />
                  {active && i.isProtected ? null : (
                    <LinkButton
                      title={active ? 'Deactivate' : 'Activate'}
                      color={active ? palette.red : undefined}
                      disabled={toggle.isPending}
                      onPress={() => confirm(`${active ? 'Deactivate' : 'Activate'} ${config.singular}?`, `"${name}" will be marked ${active ? 'Inactive. Nothing is deleted.' : 'Active again.'}`, active ? 'Deactivate' : 'Activate', () => toggle.mutate(id))}
                    />
                  )}
                </View>
              );
            })}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
