import { useState } from 'react';
import { View } from 'react-native';
import * as people from '../../../api/adminPeople';
import type { PickedFile } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { FileField } from '../../../components/FileField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { palette } from '../../../components/look/theme';
import { confirm, Panel } from '../../../components/look/ui';
import { Heading, OpenFile, useLookup } from './parts';

/** Choose a type and a file, then upload. Shared by students, applications and employees. */
function Uploader({ types, upload }: { types: { value: number; label: string }[]; upload: (file: PickedFile, typeId: number) => Promise<unknown> }) {
  const [typeId, setTypeId] = useState<number | null>(null);
  const [file, setFile] = useState<PickedFile | null>(null);
  const save = useAdminAction(() => upload(file!, typeId!));
  return (
    <Panel style={{ gap: 12 }}>
      <Select label="Document type" value={typeId} onChange={setTypeId} options={types} emptyText="Add document types on the web first." />
      <FileField label="File" value={file} onChange={setFile} disabled={save.isPending} />
      <ErrorLine error={save.error} />
      <Button
        title="Upload document"
        icon="upload"
        variant="secondary"
        disabled={!file || typeId === null}
        loading={save.isPending}
        onPress={() =>
          save.mutate(undefined, {
            onSuccess: () => {
              setFile(null);
              setTypeId(null);
            },
          })
        }
      />
    </Panel>
  );
}

const forApplicant = (t: people.DocumentType) => t.isActive && (t.appliesTo === 'STUDENT' || t.appliesTo === 'BOTH');

export function StudentDocumentsSection({ studentId }: { studentId: string }) {
  const docs = useLookup(['student-docs', studentId], () => people.getStudentDocuments(studentId));
  const types = useLookup(['document-types'], people.getDocumentTypes);
  const [waiving, setWaiving] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const waive = useAdminAction((typeId: number) => people.waiveDocument(studentId, typeId, reason.trim()));
  const remove = useAdminAction((id: number) => people.voidDocument(studentId, id));
  const d = docs.data;

  return (
    <>
      <Heading>Documents</Heading>
      <QueryState loading={docs.isPending} error={docs.error} onRetry={() => void docs.refetch()}>
        {(d?.required ?? []).map((r) => (
          <Panel key={r.documentTypeId} style={{ gap: 4 }}>
            <Text variant="body" weight="semibold" color={palette.ink}>
              {r.documentTypeName}
            </Text>
            <Muted>{r.status === 'PENDING' ? 'Not submitted' : r.status === 'WAIVED' ? 'Waived' : 'Submitted'}</Muted>
            {r.status === 'PENDING' && d?.canManage ? (
              waiving === r.documentTypeId ? (
                <View style={{ gap: 8 }}>
                  <Input label="Reason for waiving" multiline maxLength={500} value={reason} onChangeText={setReason} />
                  <ErrorLine error={waive.error} />
                  <Button title="Waive" disabled={!reason.trim()} loading={waive.isPending} onPress={() => waive.mutate(r.documentTypeId, { onSuccess: () => setWaiving(null) })} />
                  <Button title="Back" variant="ghost" onPress={() => setWaiving(null)} />
                </View>
              ) : (
                <LinkButton
                  title="Waive"
                  onPress={() => {
                    setReason('');
                    setWaiving(r.documentTypeId);
                  }}
                />
              )
            ) : null}
          </Panel>
        ))}
        {(d?.documents ?? [])
          .filter((x) => !x.voided)
          .map((x) => (
            <Panel key={x.studentDocumentId} style={{ gap: 4 }}>
              <Text variant="body" weight="semibold" color={palette.ink}>
                {x.documentTypeName}
              </Text>
              <Muted>{x.fileName ?? `Waived: ${x.waiverReason ?? ''}`}</Muted>
              <View style={{ flexDirection: 'row', gap: 20 }}>
                {x.fileName ? <OpenFile title="Open" path={people.studentDocumentPath(studentId, x.studentDocumentId)} fileName={x.fileName} /> : null}
                {d?.canManage ? (
                  <LinkButton title="Remove" color={palette.red} disabled={remove.isPending} onPress={() => confirm('Remove this document?', x.documentTypeName, 'Remove', () => remove.mutate(x.studentDocumentId))} />
                ) : null}
              </View>
            </Panel>
          ))}
        <ErrorLine error={remove.error} />
        {d?.canManage ? (
          <Uploader types={(types.data ?? []).filter(forApplicant).map((t) => ({ value: t.documentTypeId, label: t.documentName }))} upload={(file, typeId) => people.uploadStudentDocument(studentId, file, typeId, '')} />
        ) : null}
      </QueryState>
    </>
  );
}

export function AdmissionDocumentsSection({ schoolId, admissionId, locked }: { schoolId: string; admissionId: number; locked: boolean }) {
  const docs = useLookup(['admission-docs', admissionId], () => people.getAdmissionDocuments(schoolId, admissionId));
  const types = useLookup(['document-types'], people.getDocumentTypes);
  const remove = useAdminAction((id: number) => people.removeAdmissionDocument(schoolId, admissionId, id));
  return (
    <>
      <Heading>Documents</Heading>
      <QueryState loading={docs.isPending} error={docs.error} onRetry={() => void docs.refetch()}>
        {(docs.data ?? []).length === 0 ? <Muted>No documents.</Muted> : null}
        {(docs.data ?? []).map((x) => (
          <Panel key={x.applicationDocumentId} style={{ gap: 4 }}>
            <Text variant="body" weight="semibold" color={palette.ink}>
              {x.documentTypeName}
            </Text>
            <Muted>{x.fileName}</Muted>
            <View style={{ flexDirection: 'row', gap: 20 }}>
              <OpenFile title="Open" path={people.admissionDocumentPath(schoolId, admissionId, x.applicationDocumentId)} fileName={x.fileName} />
              {locked ? null : (
                <LinkButton title="Remove" color={palette.red} disabled={remove.isPending} onPress={() => confirm('Remove this document?', x.fileName, 'Remove', () => remove.mutate(x.applicationDocumentId))} />
              )}
            </View>
          </Panel>
        ))}
        <ErrorLine error={remove.error} />
        {locked ? null : (
          <Uploader types={(types.data ?? []).filter(forApplicant).map((t) => ({ value: t.documentTypeId, label: t.documentName }))} upload={(file, typeId) => people.uploadAdmissionDocument(schoolId, admissionId, file, typeId)} />
        )}
      </QueryState>
    </>
  );
}

export function EmployeeDocumentsSection({ employeeId }: { employeeId: string }) {
  const docs = useLookup(['employee-docs', employeeId], () => people.getEmployeeDocuments(employeeId));
  const lookups = useLookup(['employee-lookups'], people.getEmployeeLookups);
  const remove = useAdminAction((id: number) => people.removeEmployeeDocument(employeeId, id));
  return (
    <>
      <Heading>Documents</Heading>
      <QueryState loading={docs.isPending} error={docs.error} onRetry={() => void docs.refetch()}>
        {(docs.data ?? []).length === 0 ? <Muted>No documents.</Muted> : null}
        {(docs.data ?? []).map((x) => (
          <Panel key={x.employeeDocumentId} style={{ gap: 4 }}>
            <Text variant="body" weight="semibold" color={palette.ink}>
              {x.documentTypeName}
            </Text>
            <Muted>{x.fileName}</Muted>
            <View style={{ flexDirection: 'row', gap: 20 }}>
              <OpenFile title="Open" path={people.employeeDocumentPath(employeeId, x.employeeDocumentId)} fileName={x.fileName} />
              <LinkButton title="Remove" color={palette.red} disabled={remove.isPending} onPress={() => confirm('Remove this document?', x.fileName, 'Remove', () => remove.mutate(x.employeeDocumentId))} />
            </View>
          </Panel>
        ))}
        <ErrorLine error={remove.error} />
        <Uploader types={(lookups.data?.documentTypes ?? []).map((t) => ({ value: t.id, label: t.name }))} upload={(file, typeId) => people.uploadEmployeeDocument(employeeId, file, typeId)} />
      </QueryState>
    </>
  );
}
