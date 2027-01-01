import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as daily from '../../../api/adminDaily';
import type { Homework } from '../../../api/adminDaily';
import { messageOf } from '../../../api/errors';
import { deleteHomework, updateHomework, uploadHomeworkAttachment, type PickedFile } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { FileField } from '../../../components/FileField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { openHomeworkAttachment } from '../../../lib/attachments';
import { formatFull } from '../../../lib/dates';
import { useSchoolAdminDashboard } from '../queries';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { ErrorLine, LinkButton, Muted, useAdminAction } from './parts';

/** The sections and subjects a School Admin can choose from: all the active ones. */
function usePickers(yearId: number | undefined) {
  const sections = useQuery({ queryKey: ['admin', 'sections', yearId], queryFn: () => daily.getSections(yearId), enabled: !!yearId });
  const subjects = useQuery({ queryKey: ['admin', 'subjects'], queryFn: daily.getSubjects });
  return {
    sections: (sections.data ?? [])
      .filter((s) => s.statusName !== 'Inactive')
      .sort((a, b) => a.classSequenceOrder - b.classSequenceOrder || a.sectionName.localeCompare(b.sectionName))
      .map((s) => ({ value: s.sectionId, label: `${s.className} · ${s.sectionName}` })),
    subjects: (subjects.data ?? []).filter((s) => s.statusName !== 'Inactive').map((s) => ({ value: s.subjectId, label: s.subjectName })),
  };
}

function HomeworkForm({ item, yearId, today, done }: { item: Homework | null; yearId: number; today: string; done: (warning?: string) => void }) {
  const [sectionId, setSectionId] = useState<number | null>(null);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [teacher, setTeacher] = useState<string | null>(null);
  const [title, setTitle] = useState(item?.title ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [assigned, setAssigned] = useState(item?.assignedDate ?? today);
  const [due, setDue] = useState<string | null>(item?.dueDate ?? null);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const pickers = usePickers(yearId);
  const lookups = useQuery({ queryKey: ['admin', 'teachers', sectionId, yearId], queryFn: () => daily.getTimetableLookups(sectionId!, yearId), enabled: !item && sectionId !== null });

  const save = useAdminAction(async () => {
    const text = { title: title.trim(), description: description.trim() || null };
    const saved = item
      ? await updateHomework(item.homeworkId, { title: text.title, description: text.description ?? undefined, assignedDate: assigned, dueDate: due! })
      : await daily.createHomework({ academicYearId: yearId, sectionId: sectionId!, subjectId: subjectId!, employeeId: teacher!, assignedDate: assigned, dueDate: due!, ...text });
    if (!file) return undefined;
    // the homework exists now: if only the file fails, keep it and say so
    try {
      await uploadHomeworkAttachment(saved.homeworkId, file);
      return undefined;
    } catch (e) {
      return `The homework was saved, but the file was not attached: ${messageOf(e)}`;
    }
  });
  const removeFile = useAdminAction(() => daily.removeHomeworkAttachment(item!.homeworkId));

  function submit() {
    if (!item && (sectionId === null || subjectId === null || !teacher)) return setMissing('Choose the class, subject and teacher.');
    if (!title.trim() || !due) return setMissing('Enter a title and a due date.');
    if (due < assigned) return setMissing('The due date cannot be before the assigned date.');
    setMissing(null);
    save.mutate(undefined, { onSuccess: done });
  }

  return (
    <Panel style={{ gap: 12 }}>
      {item ? (
        <Muted>
          {item.className} · {item.sectionName} · {item.subjectName} · {item.teacherName}
        </Muted>
      ) : (
        <>
          <Select
            label="Class and section"
            value={sectionId}
            onChange={(v) => {
              setSectionId(v);
              setTeacher(null);
            }}
            options={pickers.sections}
          />
          <Select label="Subject" value={subjectId} onChange={setSubjectId} options={pickers.subjects} />
          <Select label="Teacher" value={teacher} onChange={setTeacher} options={(lookups.data?.teachers ?? []).map((t) => ({ value: t.employeeId, label: `${t.fullName} (${t.employeeId})` }))} />
        </>
      )}
      <Input label="Title" maxLength={200} value={title} onChangeText={setTitle} />
      <Input label="Description" multiline maxLength={2000} value={description} onChangeText={setDescription} />
      <DateField
        label="Assigned on"
        value={assigned}
        initial={today}
        onChange={setAssigned}
      />
      <DateField label="Due date" value={due} initial={assigned} min={assigned} onChange={setDue} />
      {item?.hasAttachment && !removeFile.isSuccess ? (
        <LinkButton title={`Remove file: ${item.attachmentFileName ?? 'attachment'}`} color={palette.red} disabled={removeFile.isPending} onPress={() => confirm('Remove the file?', item.attachmentFileName ?? '', 'Remove', () => removeFile.mutate(undefined))} />
      ) : null}
      <FileField label={item?.hasAttachment ? 'Replace the file' : 'Attachment'} value={file} onChange={setFile} disabled={save.isPending} />
      <ErrorLine error={missing ?? save.error ?? removeFile.error ?? lookups.error} />
      <Button title={item ? 'Save homework' : 'Publish homework'} onPress={submit} loading={save.isPending} />
      <Button title="Cancel" variant="ghost" onPress={() => done()} />
    </Panel>
  );
}

export function AdminHomework() {
  const today = useSchoolAdminDashboard().data?.today;
  const years = useQuery({ queryKey: ['admin', 'years'], queryFn: daily.getAcademicYears });
  const year = years.data?.find((y) => y.isCurrent) ?? years.data?.[0];
  const [sectionId, setSectionId] = useState(0);
  const [subjectId, setSubjectId] = useState(0);
  const [editing, setEditing] = useState<Homework | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const close = useCallback((warning?: string) => {
    setNotice(warning ?? null);
    setEditing(null);
  }, []);
  useCloseOnBack(editing !== null, close);
  const pickers = usePickers(year?.academicYearId);
  const list = useQuery({
    queryKey: ['admin', 'homework', year?.academicYearId, sectionId, subjectId],
    queryFn: () => daily.getHomework(year!.academicYearId, sectionId || undefined, subjectId || undefined),
    enabled: !!year,
  });
  const remove = useAdminAction(deleteHomework);

  async function openFile(h: Homework) {
    setNotice(null);
    try {
      await openHomeworkAttachment(h.homeworkId, h.attachmentFileName ?? null);
    } catch (e) {
      setNotice(messageOf(e));
    }
  }

  return (
    <AppScreen header={<PageHeader back title="Homework" subtitle={year ? `All classes · ${year.yearName}` : 'All classes'} />} onRefresh={() => void list.refetch()}>
      {editing && year && today ? (
        <HomeworkForm item={editing === 'new' ? null : editing} yearId={year.academicYearId} today={today} done={close} />
      ) : (
        <QueryState loading={years.isPending} error={years.error} onRetry={() => void years.refetch()} empty={years.data && !year ? { title: 'No academic year', message: 'Add one on the web first.' } : null}>
          <Button title="New homework" icon="plus" disabled={!today} onPress={() => setEditing('new')} />
          <Select label="Class and section" value={sectionId} onChange={setSectionId} options={[{ value: 0, label: 'All sections' }, ...pickers.sections]} />
          <Select label="Subject" value={subjectId} onChange={setSubjectId} options={[{ value: 0, label: 'All subjects' }, ...pickers.subjects]} />
          <ErrorLine error={notice ?? remove.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No homework', icon: 'book' } : null}>
            {(list.data ?? []).map((h) => (
              <Panel key={h.homeworkId} style={{ gap: 4 }}>
                <Text variant="body" weight="bold" color={palette.ink}>
                  {h.title}
                </Text>
                <Muted>
                  {h.className} · {h.sectionName} · {h.subjectName} · {h.teacherName}
                </Muted>
                <Muted>Due {formatFull(h.dueDate)}</Muted>
                {h.description ? <Text variant="small">{h.description}</Text> : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>
                  {h.hasAttachment ? <LinkButton title="Open file" onPress={() => void openFile(h)} /> : null}
                  <LinkButton title="Edit" onPress={() => setEditing(h)} />
                  <LinkButton title="Delete" color={palette.red} disabled={remove.isPending} onPress={() => confirm('Delete homework?', h.title, 'Delete', () => remove.mutate(h.homeworkId))} />
                </View>
              </Panel>
            ))}
          </QueryState>
        </QueryState>
      )}
    </AppScreen>
  );
}
