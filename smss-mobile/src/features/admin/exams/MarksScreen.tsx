import * as DocumentPicker from 'expo-document-picker';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminExams';
import type { Grid, GridStudent, MarksRow, UploadPreview } from '../../../api/adminExams';
import { ApiError } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { useLookup } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { FileLink, ReasonPanel, useSeed } from './parts';
import { badMarks, cellKey, cellView, distinct, editsToEntries, progress, remarkEntries, STATUS_LABEL, type CellEdit } from './rules';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function Student({ s, grid, edits, setEdit, remark, setRemark, improve, setImprove }: {
  s: GridStudent; grid: Grid; edits: Record<string, CellEdit>; setEdit: (key: string, e: CellEdit) => void;
  remark: string; setRemark: (v: string) => void; improve: string; setImprove: (v: string) => void;
}) {
  const locked = !grid.canEdit || !s.onRoster;
  return (
    <Panel style={{ gap: 8 }}>
      <Text variant="label" weight="bold">
        {s.rollNumber ? `${s.rollNumber}. ` : ''}
        {s.fullName}
        {s.onRoster ? '' : ' (left the section)'}
      </Text>
      {s.cells.map((c) => {
        const key = cellKey(s.studentId, c.skillId);
        const v = cellView(edits, s.studentId, c);
        const skill = grid.skills.find((k) => k.skillId === c.skillId)?.name;
        const label = skill ? `${s.fullName}: ${skill}` : `${s.fullName} ${grid.entryMode === 'MARKS' ? 'marks' : 'grade'}`;
        if (grid.entryMode === 'GRADE') {
          const value = v.state === 'ABSENT' ? 'AB' : v.state === 'EXEMPT' ? 'EX' : v.gradeCode;
          return (
            <Select
              key={key}
              label={label}
              value={value}
              disabled={locked}
              onChange={(x) => setEdit(key, x === 'AB' ? { state: 'ABSENT', marks: '', gradeCode: '' } : x === 'EX' ? { state: 'EXEMPT', marks: '', gradeCode: '' } : { state: 'ENTERED', marks: '', gradeCode: x })}
              options={[{ value: '', label: '—' }, ...grid.gradeOptions.map((o) => ({ value: o.code, label: o.label && o.label !== o.code ? `${o.code} · ${o.label}` : o.code })), { value: 'AB', label: 'Absent' }, { value: 'EX', label: 'Exempt' }]}
            />
          );
        }
        const away = v.state === 'ABSENT' || v.state === 'EXEMPT';
        const toggle = (state: 'ABSENT' | 'EXEMPT') => setEdit(key, { state: v.state === state ? 'ENTERED' : state, marks: '', gradeCode: '' });
        return (
          <View key={key} style={{ gap: 4 }}>
            <Input
              label={label}
              keyboardType="decimal-pad"
              editable={!locked && !away}
              value={away ? '' : v.marks}
              placeholder={v.state === 'ABSENT' ? 'Absent' : v.state === 'EXEMPT' ? 'Exempt' : ''}
              onChangeText={(marks) => setEdit(key, { state: 'ENTERED', marks, gradeCode: '' })}
              error={v.state === 'ENTERED' && badMarks(v.marks, grid.maxMarks ?? 0) ? `0 to ${grid.maxMarks}, at most two decimals.` : null}
            />
            {!locked ? (
              <View style={{ flexDirection: 'row', gap: 18 }}>
                <LinkButton title={v.state === 'ABSENT' ? '✓ Absent' : 'Absent'} onPress={() => toggle('ABSENT')} />
                <LinkButton title={v.state === 'EXEMPT' ? '✓ Exempt' : 'Exempt'} onPress={() => toggle('EXEMPT')} />
              </View>
            ) : null}
          </View>
        );
      })}
      {grid.canEditRemarks && s.onRoster ? <Input label={`Remark for ${s.fullName}`} maxLength={200} value={remark} onChangeText={setRemark} /> : remark ? <Muted>Remark: {remark}</Muted> : null}
      {grid.showImprovement && grid.canEditRemarks && s.onRoster ? <Input label={`${s.fullName} to improve`} maxLength={200} value={improve} onChangeText={setImprove} /> : null}
    </Panel>
  );
}

function GridView({ examSubjectId, sectionId, onDirty }: { examSubjectId: number; sectionId: number; onDirty: (dirty: boolean) => void }) {
  const q = useSeed(['grid', examSubjectId, sectionId], () => api.getGrid(examSubjectId, sectionId));
  const [edits, setEdits] = useState<Record<string, CellEdit>>({});
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [improve, setImprove] = useState<Record<string, string>>({});
  const [upload, setUpload] = useState<UploadPreview | null>(null);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);
  const clear = () => {
    setEdits({});
    setRemarks({});
    setImprove({});
  };
  const dirty = Object.keys(edits).length + Object.keys(remarks).length + Object.keys(improve).length;
  useEffect(() => onDirty(dirty > 0), [dirty, onDirty]);

  const take = (g: Grid) => {
    q.set(g);
    clear();
    setReopening(false);
  };
  // the typed entries go first, so what is submitted is what is on screen
  async function saveTyped(g: Grid): Promise<Grid> {
    const entries = editsToEntries(g, edits);
    const extra = remarkEntries(g, remarks, improve);
    if (entries.length) return api.saveGrid(g.examSubjectId, g.sectionId, g.version, entries, extra);
    if (extra.length) return api.saveRemarks(g.examSubjectId, g.sectionId, extra);
    return g;
  }
  const save = useAdminAction(async () => take(await saveTyped(q.data!)));
  const submit = useAdminAction(async () => {
    const fresh = await saveTyped(q.data!);
    take(fresh);
    q.set(await api.submitGrid(fresh.examSubjectId, fresh.sectionId, fresh.version));
  });
  const accept = useAdminAction(async () => take(await api.acceptGrid(examSubjectId, sectionId, q.data!.version)));
  const reopen = useAdminAction(async (reason: string) => take(await api.reopenGrid(examSubjectId, sectionId, q.data!.version, reason)));
  const preview = useAdminAction(api.previewUpload.bind(null, examSubjectId, sectionId));
  const busy = save.isPending || submit.isPending || accept.isPending || reopen.isPending;
  const failure = save.error ?? submit.error ?? accept.error ?? reopen.error;
  const stale = failure instanceof ApiError && failure.kind === 'conflict';

  async function pick() {
    setFileProblem(null);
    setUpload(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: XLSX, copyToCacheDirectory: true, multiple: false });
      if (picked.canceled) return;
      const a = picked.assets[0];
      if (!/\.xlsx$/i.test(a.name)) return setFileProblem('Only .xlsx files can be uploaded.');
      if (a.size && a.size > 1024 * 1024) return setFileProblem('That file is larger than 1 MB.');
      preview.mutate({ uri: a.uri, name: a.name, mimeType: XLSX }, { onSuccess: setUpload });
    } catch {
      setFileProblem('Could not open the file picker. Please try again.');
    }
  }

  function fill(u: UploadPreview) {
    setEdits((current) => {
      const next = { ...current };
      for (const e of u.entries)
        next[cellKey(e.studentId, e.skillId)] =
          e.state === 'ABSENT' || e.state === 'EXEMPT' ? { state: e.state, marks: '', gradeCode: '' } : { state: 'ENTERED', marks: e.marks != null ? String(e.marks) : '', gradeCode: e.gradeCode ?? '' };
      return next;
    });
    setUpload(null);
  }

  const g = q.data;
  const bad = !!g && g.entryMode === 'MARKS' && g.students.some((s) => s.cells.some((c) => { const v = cellView(edits, s.studentId, c); return v.state === 'ENTERED' && badMarks(v.marks, g.maxMarks ?? 0); }));
  const count = g ? progress(g, edits) : { done: 0, total: 0 };
  return (
    <QueryState loading={q.isPending} error={q.error} onRetry={() => void q.refetch()}>
      {g ? (
        <>
          <Panel style={{ gap: 6 }}>
            <Text variant="body" weight="bold">
              {g.subjectName} · {g.examName} · {g.className} {g.sectionName}
            </Text>
            <Muted>
              {g.locked ? 'Locked' : STATUS_LABEL[g.status]} · {count.done} of {count.total} entered
              {g.entryMode === 'MARKS' ? ` · out of ${g.maxMarks}` : ''}
              {dirty ? ' · not saved' : ''}
            </Muted>
            {g.readOnlyReason ? <Muted>{g.readOnlyReason}</Muted> : null}
            <FileLink title="Excel template" path={api.templatePath(examSubjectId, sectionId)} fileName={`marks-${g.className}-${g.sectionName}-${g.examName}-${g.subjectName}.xlsx`} />
            {g.canEdit ? <LinkButton title={preview.isPending ? 'Reading the file…' : 'Upload a filled Excel sheet'} disabled={preview.isPending} onPress={() => void pick()} /> : null}
            <ErrorLine error={fileProblem ?? preview.error} />
          </Panel>
          {upload ? (
            <Panel style={{ gap: 6 }}>
              <Text variant="label" weight="bold">
                Excel file: {upload.cells} cells from {upload.rows} rows
              </Text>
              {upload.issues.slice(0, 8).map((i) => (
                <Muted key={`${i.row}-${i.message}`}>
                  {i.row ? `Row ${i.row}: ` : ''}
                  {i.message}
                </Muted>
              ))}
              {upload.issues.length > 8 ? <Muted>…and {upload.issues.length - 8} more.</Muted> : null}
              <Button title="Fill the grid" disabled={upload.issues.length > 0} onPress={() => fill(upload)} />
              <Button title="Discard the file" variant="ghost" onPress={() => setUpload(null)} />
            </Panel>
          ) : null}
          {g.students.map((s) => (
            <Student
              key={s.studentId}
              s={s}
              grid={g}
              edits={edits}
              setEdit={(key, e) => setEdits((m) => ({ ...m, [key]: e }))}
              remark={remarks[s.studentId] ?? s.remark ?? ''}
              setRemark={(v) => setRemarks((m) => ({ ...m, [s.studentId]: v }))}
              improve={improve[s.studentId] ?? s.improvement ?? ''}
              setImprove={(v) => setImprove((m) => ({ ...m, [s.studentId]: v }))}
            />
          ))}
          <ErrorLine error={failure} />
          {stale ? <Button title="Reload the latest (keeps what you typed)" variant="secondary" onPress={() => { save.reset(); submit.reset(); accept.reset(); reopen.reset(); void q.refetch(); }} /> : null}
          {g.canEdit ? (
            <>
              <Button title="Save draft" variant="secondary" disabled={busy || bad || !dirty} loading={save.isPending} onPress={() => save.mutate(undefined)} />
              <Button
                title="Submit for review"
                disabled={busy || bad || count.done < count.total}
                loading={submit.isPending}
                onPress={() => confirm('Submit for review?', `${g.subjectName}, ${g.className} ${g.sectionName}. Nobody can change the marks until it is reopened.`, 'Submit', () => submit.mutate(undefined))}
              />
              {count.done < count.total ? <Muted>Submit opens when every student has marks, Absent or Exempt.</Muted> : null}
            </>
          ) : g.canEditRemarks ? (
            <Button title="Save remarks" variant="secondary" disabled={busy || !dirty} loading={save.isPending} onPress={() => save.mutate(undefined)} />
          ) : null}
          {g.canAccept ? <Button title="Accept" disabled={busy} loading={accept.isPending} onPress={() => accept.mutate(undefined)} /> : null}
          {g.canReopen ? (
            reopening ? (
              <ReasonPanel label="Why are you reopening it?" button="Reopen now" busy={reopen.isPending} onRun={(r) => reopen.mutate(r)} onCancel={() => setReopening(false)} />
            ) : (
              <Button title="Reopen" variant="secondary" onPress={() => setReopening(true)} />
            )
          ) : null}
        </>
      ) : null}
    </QueryState>
  );
}

interface Wording {
  title?: string;
  subtitle?: string;
  emptyTitle?: string;
  emptyMessage?: string;
}

/** Exam marks, for the School Admin and (as a tab) the teacher: the server decides which rows each one gets and may enter. */
export function AdminMarks({ title = 'Marks entry', subtitle, emptyTitle = 'Nothing to enter marks for yet.', emptyMessage = 'Set up a report scheme with exams first.' }: Wording) {
  const router = useRouter();
  const params = useLocalSearchParams<{ examSubjectId?: string; sectionId?: string }>();
  const context = useLookup(['marks-context'], api.getMarksContext);
  const rows = context.data?.rows ?? [];
  const [chosen, setChosen] = useState<{ examSubjectId: number; sectionId: number } | null>(null);
  const [dirty, setDirty] = useState(false);
  const wanted = chosen ?? { examSubjectId: Number(params.examSubjectId), sectionId: Number(params.sectionId) };
  const row = rows.find((r) => r.examSubjectId === wanted.examSubjectId && r.sectionId === wanted.sectionId) ?? rows.find((r) => r.canEnter) ?? rows[0];
  // held once found: after a submit the row may no longer be one you can enter, and the screen must not move
  if (!chosen && row) setChosen({ examSubjectId: row.examSubjectId, sectionId: row.sectionId });
  const inScheme = rows.filter((r) => r.schemeId === row?.schemeId);
  const inExam = inScheme.filter((r) => r.examId === row?.examId);
  const subjects = inExam.filter((r) => r.sectionId === row?.sectionId);
  const guard = (go: () => void) => (dirty ? confirm('Leave unsaved marks?', 'What you typed is not saved.', 'Leave them', go) : go());
  const pick = (r?: MarksRow) => r && guard(() => { setDirty(false); setChosen(r); });
  const leave = useCallback(() => confirm('Leave unsaved marks?', 'What you typed is not saved.', 'Leave them', () => router.back()), [router]);
  const focused = useIsFocused(); // as a tab it stays mounted: the back button must not be caught on another tab
  useCloseOnBack(dirty && focused, leave);
  return (
    <AppScreen header={<PageHeader back onBack={dirty ? leave : undefined} title={title} subtitle={subtitle} />}>
      <QueryState loading={context.isPending} error={context.error} onRetry={() => void context.refetch()} empty={rows.length ? null : { title: emptyTitle, message: emptyMessage }}>
        {row ? (
          <>
            <Panel style={{ gap: 12 }}>
              {distinct(rows, (r) => r.schemeId).length > 1 ? (
                <Select label="Report scheme" value={row.schemeId} onChange={(v) => pick(rows.find((r) => r.schemeId === v))} options={distinct(rows, (r) => r.schemeId).map((r) => ({ value: r.schemeId, label: r.schemeName }))} />
              ) : null}
              <Select label="Exam" value={row.examId} onChange={(v) => pick(inScheme.find((r) => r.examId === v))} options={distinct(inScheme, (r) => r.examId).map((r) => ({ value: r.examId, label: `${r.termName} · ${r.examName}` }))} />
              <Select label="Section" value={row.sectionId} onChange={(v) => pick(inExam.find((r) => r.sectionId === v))} options={distinct(inExam, (r) => r.sectionId).map((r) => ({ value: r.sectionId, label: `${r.className} ${r.sectionName}` }))} />
              <Select label="Subject" value={row.examSubjectId} onChange={(v) => pick(subjects.find((r) => r.examSubjectId === v))} options={subjects.map((r) => ({ value: r.examSubjectId, label: `${r.subjectName} (${r.locked ? 'Locked' : STATUS_LABEL[r.status]})` }))} />
            </Panel>
            <GridView key={`${row.examSubjectId}-${row.sectionId}`} examSubjectId={row.examSubjectId} sectionId={row.sectionId} onDirty={setDirty} />
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
