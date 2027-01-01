import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminAcademics';
import { getAcademicYears, getSections, getSubjects } from '../../../api/adminDaily';
import { createAssessment, getAssessmentRoster, getAssessmentTypes } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { markInvalid, markList, testProblem, type MarkRow } from './rules';

function Marks({ rows, max, onChange }: { rows: MarkRow[]; max: number; onChange: (rows: MarkRow[]) => void }) {
  const patch = (id: string, next: Partial<MarkRow>) => onChange(rows.map((r) => (r.studentId === id ? { ...r, ...next } : r)));
  return (
    <>
      <Heading>{`Marks (${rows.length} students)`}</Heading>
      {rows.map((r) => (
        <Panel key={r.studentId} style={{ gap: 6 }}>
          <Text variant="label">
            {r.roll ? `${r.roll}. ` : ''}
            {r.name}
          </Text>
          {r.absent ? null : <Input label="Marks" keyboardType="decimal-pad" value={r.marks} onChangeText={(marks) => patch(r.studentId, { marks })} error={r.marks && markInvalid(r, max) ? 'Check this mark' : undefined} />}
          <Toggle label="Absent" value={r.absent} onChange={(absent) => patch(r.studentId, { absent, marks: '' })} />
        </Panel>
      ))}
    </>
  );
}

/** Record a test (id null) or edit one. Mounted only once its class list is known, so a refetch never overwrites typed marks. */
function TestForm({ test, rows: initial, today, create, done }: { test: (api.Assessment & { marks: api.Mark[] }) | null; rows: MarkRow[]; today: string; create: { academicYearId: number; sectionId: number; subjectId: number; assessmentTypeId: number; employeeId: string } | null; done: () => void }) {
  const [title, setTitle] = useState(test?.title ?? '');
  const [date, setDate] = useState(test?.testDate.slice(0, 10) ?? today);
  const [max, setMax] = useState(test ? String(test.maxMarks) : '');
  const [rows, setRows] = useState(initial);
  const problem = testProblem(title, max, rows);
  const save = useAdminAction(async () => {
    const common = { title: title.trim(), testDate: date, maxMarks: Number(max), marks: markList(rows) };
    if (test) return api.updateAssessment(test.assessmentId, common);
    return createAssessment({ ...create!, ...common, marks: common.marks.map((m) => ({ studentId: m.studentId, isAbsent: m.isAbsent, obtainedMarks: m.obtainedMarks ?? undefined })) });
  });
  return (
    <>
      <Panel style={{ gap: 12 }}>
        <Input label="Title" maxLength={200} value={title} onChangeText={setTitle} />
        <DateField label="Test date" value={date} initial={today} max={today} onChange={setDate} />
        <Input label="Maximum marks" keyboardType="decimal-pad" value={max} onChangeText={setMax} />
      </Panel>
      <Marks rows={rows} max={Number(max)} onChange={setRows} />
      <ErrorLine error={save.error} />
      {problem ? <Muted>{problem}</Muted> : null}
      <Button title={test ? 'Update' : 'Save test'} disabled={!!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </>
  );
}

function NewTest({ today, yearId, lookupYear, done }: { today: string; yearId: number; lookupYear: number; done: () => void }) {
  const sections = useLookup(['year-sections', yearId], () => getSections(yearId));
  const types = useLookup(['assessment-types'], getAssessmentTypes);
  const [sectionId, setSection] = useState<number | null>(null);
  const [subjectId, setSubject] = useState<number | null>(null);
  const [teacher, setTeacher] = useState<string | null>(null);
  const [typeId, setType] = useState<number | null>(null);
  const lookups = useLookup(['section-lookups', sectionId, lookupYear], () => api.getSectionLookups(sectionId!, lookupYear), !!sectionId);
  const roster = useLookup(['assessment-roster', yearId, sectionId, subjectId], () => getAssessmentRoster(yearId, sectionId!, subjectId!), !!sectionId && !!subjectId);
  const type = typeId ?? (types.data?.length === 1 ? types.data[0].assessmentTypeId : null);
  const ready = !!sectionId && !!subjectId && !!teacher && !!type && !!roster.data;

  return (
    <>
      <Panel style={{ gap: 12 }}>
        <Select
          label="Section"
          value={sectionId}
          onChange={(v) => {
            setSection(v);
            setSubject(null);
          }}
          options={(sections.data ?? []).filter((s) => s.statusName !== 'Inactive').map((s) => ({ value: s.sectionId, label: `${s.className} ${s.sectionName}` }))}
        />
        <Select label="Subject" value={subjectId} onChange={setSubject} options={(lookups.data?.subjects ?? []).map((s) => ({ value: s.subjectId, label: s.subjectName }))} />
        <Select label="Teacher (owner)" value={teacher} onChange={setTeacher} options={(lookups.data?.teachers ?? []).map((t) => ({ value: t.employeeId, label: t.fullName }))} />
        <Select label="Type" value={type} onChange={setType} options={(types.data ?? []).map((t) => ({ value: t.assessmentTypeId, label: t.typeName }))} />
        <ErrorLine error={lookups.error ?? roster.error ?? types.error} />
        {ready ? null : <Muted>Choose all four to list the students.</Muted>}
      </Panel>
      {ready ? (
        <TestForm
          key={`${sectionId}-${subjectId}`}
          test={null}
          today={today}
          rows={roster.data!.map((s) => ({ studentId: s.studentId, name: s.fullName, roll: s.rollNumber ?? '', marks: '', absent: false }))}
          create={{ academicYearId: yearId, sectionId: sectionId!, subjectId: subjectId!, assessmentTypeId: type!, employeeId: teacher! }}
          done={done}
        />
      ) : (
        <Button title="Cancel" variant="ghost" onPress={done} />
      )}
    </>
  );
}

/** The roster first (a student who joined later starts empty), then the form on the saved marks. */
function EditTest({ id, today, done }: { id: number; today: string; done: () => void }) {
  const test = useLookup(['assessment', id], () => api.getAssessment(id));
  const t = test.data;
  const roster = useLookup(['assessment-roster', t?.academicYearId, t?.sectionId, t?.subjectId], () => getAssessmentRoster(t!.academicYearId, t!.sectionId, t!.subjectId), !!t);
  if (!t || !roster.data) return <QueryState loading={!test.error && !roster.error} error={test.error ?? roster.error} onRetry={() => void test.refetch()}>{null}</QueryState>;
  const saved = new Map(t.marks.map((m) => [m.studentId, m]));
  const rows = roster.data.map((s) => {
    const m = saved.get(s.studentId);
    return { studentId: s.studentId, name: s.fullName, roll: s.rollNumber ?? '', marks: m?.isAbsent || m?.obtainedMarks == null ? '' : String(m.obtainedMarks), absent: !!m?.isAbsent };
  });
  const left = t.marks.filter((m) => !roster.data.some((s) => s.studentId === m.studentId));
  return (
    <>
      <Muted>
        {t.className} {t.sectionName} · {t.subjectName}
      </Muted>
      {left.length ? <Muted>Not changed (left the section): {left.map((m) => m.fullName).join(', ')}.</Muted> : null}
      <TestForm test={t} rows={rows} today={today} create={null} done={done} />
    </>
  );
}

export function AdminAssessments() {
  const today = useSchoolAdminDashboard().data?.today;
  const years = useLookup(['years'], getAcademicYears);
  const subjects = useLookup(['subjects'], getSubjects);
  const current = years.data?.find((y) => y.isCurrent)?.academicYearId ?? years.data?.[0]?.academicYearId ?? null;
  const [pickedYear, setYear] = useState<number | null>(null);
  const year = pickedYear ?? current;
  const sections = useLookup(['year-sections', year], () => getSections(year!), !!year);
  const [sectionId, setSection] = useState(0);
  const [subjectId, setSubject] = useState(0);
  const [form, setForm] = useState<number | 'new' | null>(null);
  const close = useCallback(() => setForm(null), []);
  useCloseOnBack(form !== null, close);
  const list = useLookup(['assessments', year, sectionId, subjectId], () => api.getAssessments({ academicYearId: year!, sectionId: sectionId || undefined, subjectId: subjectId || undefined }), !!year);
  const drop = useAdminAction(api.deleteAssessment);

  return (
    <AppScreen header={<PageHeader back title="Tests" subtitle="Internal assessments" />} onRefresh={form === null ? () => void list.refetch() : undefined}>
      {form === 'new' && today && current ? (
        // new entries always go to the school's current year
        <NewTest today={today} yearId={current} lookupYear={current} done={close} />
      ) : typeof form === 'number' && today ? (
        <EditTest id={form} today={today} done={close} />
      ) : (
        <>
          <Button title="Record a test" icon="plus" disabled={!today || !current} onPress={() => setForm('new')} />
          <Select label="Academic year" value={year} onChange={setYear} options={(years.data ?? []).map((y) => ({ value: y.academicYearId, label: y.yearName }))} />
          <Select label="Section" value={sectionId} onChange={setSection} options={[{ value: 0, label: 'All sections' }, ...(sections.data ?? []).map((s) => ({ value: s.sectionId, label: `${s.className} ${s.sectionName}` }))]} />
          <Select label="Subject" value={subjectId} onChange={setSubject} options={[{ value: 0, label: 'All subjects' }, ...(subjects.data ?? []).map((s) => ({ value: s.subjectId, label: s.subjectName }))]} />
          <ErrorLine error={drop.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No tests recorded', icon: 'edit' } : null}>
            {(list.data ?? []).map((a) => (
              <Panel key={a.assessmentId} style={{ gap: 4 }}>
                <Text variant="body" weight="bold" color={palette.ink}>
                  {a.title}
                </Text>
                <Muted>
                  {a.className} {a.sectionName} · {a.subjectName} · {a.assessmentTypeName}
                </Muted>
                <Muted>
                  {formatFull(a.testDate.slice(0, 10))} · out of {a.maxMarks} · {a.studentCount} student(s), {a.absentCount} absent · {a.teacherName}
                </Muted>
                <View style={{ flexDirection: 'row', gap: 20 }}>
                  <LinkButton title="Marks" onPress={() => setForm(a.assessmentId)} />
                  <LinkButton title="Delete" color={palette.red} disabled={drop.isPending} onPress={() => confirm('Delete this test?', `${a.title} and its marks.`, 'Delete', () => drop.mutate(a.assessmentId))} />
                </View>
              </Panel>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
