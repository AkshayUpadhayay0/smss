import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import * as api from '../../../api/adminLifecycle';
import type { ImportPreview, ImportResult } from '../../../api/adminLifecycle';
import type { PickedFile } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { Segmented } from '../../../components/Segmented';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { Heading, ListItem, OpenFile, Toggle } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function AdminImport() {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [filter, setFilter] = useState<'all' | 'ERROR' | 'WARNING'>('all');
  const [fromStart, setFromStart] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [reason, setReason] = useState('');
  const check = useAdminAction((f: PickedFile) => api.previewImport(f));
  const commit = useAdminAction(() => api.commitImport(file!, fromStart ? reason.trim() : null));

  async function pick() {
    setProblem(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: XLSX, copyToCacheDirectory: true, multiple: false });
      if (picked.canceled) return;
      const a = picked.assets[0];
      if (!/\.xlsx$/i.test(a.name)) return setProblem('Only .xlsx files can be imported.');
      if (a.size && a.size > 1024 * 1024) return setProblem('That file is larger than 1 MB. Split it into smaller files.');
      setFile({ uri: a.uri, name: a.name, mimeType: XLSX });
      setPreview(null);
    } catch {
      setProblem('Could not open the file picker. Please try again.');
    }
  }

  function startOver() {
    setFile(null);
    setPreview(null);
    setResult(null);
    setFromStart(false);
    setConfirmed(false);
    setReason('');
    setFilter('all');
    check.reset();
    commit.reset();
  }

  const p = preview;
  const rows = (p?.rows ?? []).filter((r) => filter === 'all' || r.status === filter);
  const feesReady = !fromStart || (confirmed && !!reason.trim());

  return (
    <AppScreen header={<PageHeader back title="Import Students" subtitle="Existing students from Excel" />}>
      {result ? (
        <>
          <Panel style={{ gap: 6 }}>
            <Text variant="body" weight="bold" color={palette.green}>
              {result.imported} student(s) added to {result.academicYearName}.
            </Text>
            <Muted>
              Student IDs {result.firstStudentId} to {result.lastStudentId}
            </Muted>
            <Muted>
              Fees: {result.feesAssigned ?? 0} assigned, {result.feesNoStructure ?? 0} without a fee structure, {result.feesFailed?.length ?? 0} failed
            </Muted>
            {result.skippedRows ? <ErrorLine error={`${result.skippedRows} row(s) were not imported (sheet rows ${(result.skippedRowNumbers ?? []).join(', ')}).`} /> : null}
            {(result.feesFailed ?? []).map((f) => (
              <ErrorLine key={f.studentId} error={`${f.studentName}: ${f.reason}`} />
            ))}
            {result.notes.map((n) => (
              <Muted key={n}>{n}</Muted>
            ))}
          </Panel>
          <Button title="Import another file" variant="secondary" onPress={startOver} />
        </>
      ) : (
        <>
          <Panel style={{ gap: 8 }}>
            <Muted>1. Download the template; its Class and Section lists come from your school. 2. Fill one student per row (.xlsx, up to 1 MB). 3. Check the file: nothing is saved until you confirm.</Muted>
            <OpenFile title="Download template" path={api.importTemplatePath} fileName="students-template.xlsx" />
          </Panel>
          <Button title={file ? file.name : 'Choose an .xlsx file'} icon="paperclip" variant="secondary" onPress={() => void pick()} />
          <ErrorLine error={problem ?? check.error} />
          <Button title="Check file" disabled={!file} loading={check.isPending} onPress={() => check.mutate(file!, { onSuccess: setPreview })} />
          {p ? (
            p.fileErrors.length ? (
              p.fileErrors.map((m) => <ErrorLine key={m} error={m} />)
            ) : (
              <>
                <Panel style={{ gap: 4 }}>
                  <Text variant="label">
                    {p.summary.total} rows · {p.summary.ok} ready · {p.summary.warnings} warnings · {p.summary.errors} errors
                  </Text>
                  {p.summary.errors ? <Muted>Rows with an error are skipped. {p.summary.importable} can be imported.</Muted> : null}
                  {(p.classesWithoutFeeStructure ?? []).map((c) => (
                    <ErrorLine key={c.className} error={`${c.className} has no fee structure: ${c.students} student(s) get no fees.`} />
                  ))}
                </Panel>
                {p.yearStarted && p.yearStart ? (
                  <>
                    <Toggle label={`Charge from the year’s start (${formatFull(p.yearStart.slice(0, 10))})`} value={fromStart} onChange={setFromStart} />
                    {fromStart ? (
                      <>
                        <Toggle label="I confirm: dues dated before today will be created and logged" value={confirmed} onChange={setConfirmed} />
                        <Input label="Reason" multiline maxLength={500} value={reason} onChangeText={setReason} />
                      </>
                    ) : null}
                  </>
                ) : null}
                <ErrorLine error={commit.error} />
                <Button
                  title={`Import ${p.summary.importable} student(s)`}
                  disabled={!p.summary.canImport || !feesReady}
                  loading={commit.isPending}
                  onPress={() => confirm('Import these students?', `${p.summary.importable} student(s) into ${p.academicYearName}.`, 'Import', () => commit.mutate(undefined, { onSuccess: setResult }))}
                />
                <Heading>Rows</Heading>
                <Segmented
                  options={[
                    { value: 'all', label: 'All' },
                    { value: 'ERROR', label: 'Errors' },
                    { value: 'WARNING', label: 'Warnings' },
                  ]}
                  value={filter}
                  onChange={setFilter}
                />
                {rows.map((r) => (
                  <ListItem key={r.rowNumber} title={`Row ${r.rowNumber}: ${r.fullName || '—'}`} lines={[`${r.className} ${r.sectionName}`, ...r.messages, r.guardianHint]} right={r.status} />
                ))}
              </>
            )
          ) : null}
        </>
      )}
    </AppScreen>
  );
}
