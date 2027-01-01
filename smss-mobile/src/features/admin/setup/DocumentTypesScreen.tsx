import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { ListItem, Toggle, useLookup, useSchoolId } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';

const APPLIES: Record<api.AppliesTo, string> = { STUDENT: 'Student', EMPLOYEE: 'Employee', BOTH: 'Both' };

function Form({ schoolId, item, done }: { schoolId: string; item: api.DocumentType | null; done: () => void }) {
  const [name, setName] = useState(item?.documentName ?? '');
  const [code, setCode] = useState(item?.documentCode ?? '');
  const [applies, setApplies] = useState<api.AppliesTo | null>(item?.appliesTo ?? null);
  const [required, setRequired] = useState(item?.isRequired ?? false);
  const save = useAdminAction(() => api.saveDocumentType(schoolId, item?.documentTypeId ?? null, { documentName: name.trim(), documentCode: code.trim().toUpperCase(), appliesTo: applies!, isRequired: required }));
  useCloseOnBack(true, done);
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Document name" maxLength={50} value={name} onChangeText={setName} />
      <Input label="Document code" hint="Saved in upper case, unique in your school" maxLength={20} autoCapitalize="characters" value={code} onChangeText={setCode} />
      <Select label="Applies to" value={applies} onChange={setApplies} options={(Object.keys(APPLIES) as api.AppliesTo[]).map((k) => ({ value: k, label: APPLIES[k] }))} />
      <Toggle label="This document is required" value={required} onChange={setRequired} />
      <ErrorLine error={save.error} />
      <Button title={item ? 'Save' : 'Add document type'} disabled={!name.trim() || !code.trim() || !applies} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminDocumentTypes() {
  const schoolId = useSchoolId();
  const list = useLookup(['setup-document-types'], () => api.getDocumentTypes(schoolId), !!schoolId);
  const [editing, setEditing] = useState<api.DocumentType | 'new' | null>(null);
  const toggle = useAdminAction((id: number) => api.toggleDocumentType(schoolId, id));
  return (
    <AppScreen header={<PageHeader back title="Document types" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      {editing ? (
        <Form schoolId={schoolId} item={editing === 'new' ? null : editing} done={() => setEditing(null)} />
      ) : (
        <>
          <Button title="Add document type" icon="plus" onPress={() => setEditing('new')} />
          <ErrorLine error={toggle.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()}>
            {list.data?.length ? null : <Muted>No document types yet.</Muted>}
            {[...(list.data ?? [])]
              .sort((a, b) => a.documentName.localeCompare(b.documentName))
              .map((d) => (
                <View key={d.documentTypeId}>
                  <ListItem
                    title={d.documentName}
                    lines={[`${d.documentCode} · ${APPLIES[d.appliesTo] ?? d.appliesTo}`, d.isRequired ? `Required${d.requiredFrom ? ` from ${formatFull(d.requiredFrom.slice(0, 10))}` : ''}` : 'Optional']}
                    right={d.isActive ? null : 'Inactive'}
                    onPress={() => setEditing(d)}
                  />
                  <LinkButton
                    title={d.isActive ? 'Deactivate' : 'Activate'}
                    color={d.isActive ? palette.red : undefined}
                    onPress={() => confirm(`${d.isActive ? 'Deactivate' : 'Activate'} document type?`, `"${d.documentName}" will be marked ${d.isActive ? 'Inactive. Nothing is deleted.' : 'Active again.'}`, d.isActive ? 'Deactivate' : 'Activate', () => toggle.mutate(d.documentTypeId))}
                  />
                </View>
              ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
