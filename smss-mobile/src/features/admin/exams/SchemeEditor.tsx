import { useState } from 'react';
import * as api from '../../../api/adminExams';
import type { Mode, SaveScheme, Scheme, SchemeCell } from '../../../api/adminExams';
import { getAcademicYears } from '../../../api/adminDaily';
import { getClasses } from '../../../api/adminPeople';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { confirm, Panel } from '../../../components/look/ui';
import { useSeed } from './parts';
import { parseSkills, skillsProblem, termsProblem, termTotal, toTerms, type TermRow } from './rules';

type Saved = (s: Scheme) => void;

export function SchemeDetails({ scheme, saved }: { scheme: Scheme | null; saved: Saved }) {
  const years = useLookup(['years'], getAcademicYears);
  const scales = useLookup(['scales'], api.getScales);
  const templates = useLookup(['templates'], api.getTemplates);
  const [form, setForm] = useState(() => ({
    name: scheme?.schemeName ?? '', yearId: scheme?.academicYearId ?? null, mode: (scheme?.evaluationMode ?? 'MARKS') as Mode, scaleId: scheme?.gradeScaleId ?? 0,
    template: scheme?.templateKey ?? 'classic-card', attendance: scheme?.attendanceSource ?? 'AUTO', combine: scheme?.yearCombine ?? 'SUM_OF_TERMS', rounding: scheme?.percentageRounding ?? 'ROUND_HALF_UP',
    subjectPass: String(scheme?.subjectPassPercent ?? 33), overallPass: String(scheme?.overallPassPercent ?? 33), rank: scheme?.showRank ?? false, rankScope: scheme?.rankScope ?? 'SECTION',
  }));
  const set = (part: Partial<typeof form>) => setForm((f) => ({ ...f, ...part }));
  const yearList = (years.data ?? []).filter((y) => (y.statusName ?? 'Active') === 'Active').map((y) => ({ value: y.academicYearId, label: y.yearName, current: y.isCurrent }));
  if (scheme && !yearList.some((y) => y.value === scheme.academicYearId)) yearList.unshift({ value: scheme.academicYearId, label: scheme.academicYearName, current: false });
  const yearId = form.yearId ?? (yearList.find((y) => y.current) ?? yearList[0])?.value ?? null;
  const scaleList = (scales.data ?? []).filter((s) => s.kind === (form.mode === 'MARKS' ? 'PERCENT_BANDS' : 'RATING'));
  const compatible = (templates.data ?? []).filter((t) => t.modes.includes(form.mode));
  const marks = form.mode === 'MARKS';
  const valid = !!form.name.trim() && yearId !== null && !!form.template && (marks || !!form.scaleId);
  const body = (): SaveScheme => ({
    name: form.name.trim(), academicYearId: yearId!, evaluationMode: form.mode, gradeScaleId: form.scaleId || null, yearCombine: form.combine, subjectPassPercent: Number(form.subjectPass),
    overallPassPercent: Number(form.overallPass), showRank: form.rank, rankScope: form.rankScope, attendanceSource: form.attendance, percentageRounding: form.rounding, templateKey: form.template,
  });
  const save = useAdminAction(() => api.saveScheme(scheme?.schemeId ?? null, body()));
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Scheme name" maxLength={80} value={form.name} onChangeText={(name) => set({ name })} />
      <Select label="Academic year" value={yearId} onChange={(v) => set({ yearId: v })} options={yearList} disabled={!!scheme && (scheme.classes.length > 0 || scheme.terms.length > 0)} />
      <Select
        label="Evaluation"
        value={form.mode}
        disabled={!!scheme?.cells.length}
        onChange={(mode) => set({ mode, scaleId: 0, template: (templates.data ?? []).find((t) => t.key === form.template)?.modes.includes(mode) ? form.template : ((templates.data ?? []).find((t) => t.modes.includes(mode))?.key ?? '') })}
        options={[{ value: 'MARKS', label: 'Marks (totals, percentage, result)' }, { value: 'GRADES', label: 'Grades only (no marks)' }]}
      />
      <Select label="Grade scale" value={form.scaleId} onChange={(scaleId) => set({ scaleId })} options={[{ value: 0, label: marks ? 'No grade shown' : 'Choose a scale' }, ...scaleList.map((s) => ({ value: s.gradeScaleId, label: s.scaleName }))]} />
      <Select label="Card layout" value={form.template} onChange={(template) => set({ template })} options={compatible.map((t) => ({ value: t.key, label: `${t.name} · ${t.orientation}${t.implemented ? '' : ' (printing comes later)'}` }))} />
      <Select label="Attendance on the card" value={form.attendance} onChange={(attendance) => set({ attendance })} options={[{ value: 'AUTO', label: 'Taken from SMSS attendance' }, { value: 'MANUAL', label: 'Typed in by the class teacher' }]} />
      {marks ? (
        <>
          <Select label="Combine the terms" value={form.combine} onChange={(combine) => set({ combine })} options={[{ value: 'SUM_OF_TERMS', label: 'Add the terms together' }, { value: 'WEIGHTED', label: 'Weighted by term' }]} />
          <Select label="Percentage rounding" value={form.rounding} onChange={(rounding) => set({ rounding })} options={[{ value: 'ROUND_HALF_UP', label: 'Round' }, { value: 'TRUNCATE', label: 'Cut off' }]} />
          <Input label="Pass mark per subject (%)" keyboardType="decimal-pad" value={form.subjectPass} onChangeText={(subjectPass) => set({ subjectPass })} />
          <Input label="Pass mark overall (%)" keyboardType="decimal-pad" value={form.overallPass} onChangeText={(overallPass) => set({ overallPass })} />
        </>
      ) : null}
      <Toggle label="Show rank on the card" value={form.rank} onChange={(rank) => set({ rank })} />
      {form.rank && marks ? <Select label="Rank among" value={form.rankScope} onChange={(rankScope) => set({ rankScope })} options={[{ value: 'SECTION', label: 'The section' }, { value: 'CLASS', label: 'The whole class' }]} /> : null}
      <ErrorLine error={save.error ?? years.error ?? scales.error ?? templates.error} />
      <Button title={scheme ? 'Save details' : 'Create scheme'} disabled={!valid} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: saved })} />
    </Panel>
  );
}

function Classes({ scheme, saved }: { scheme: Scheme; saved: Saved }) {
  const classes = useLookup(['classes', scheme.academicYearId], () => getClasses(scheme.academicYearId));
  const [picked, setPicked] = useState(scheme.classes.map((c) => c.classId));
  const save = useAdminAction(() => api.saveSchemeClasses(scheme.schemeId, picked));
  const removing = scheme.classes.filter((c) => !picked.includes(c.classId));
  const go = () => save.mutate(undefined, { onSuccess: saved });
  return (
    <Panel style={{ gap: 8 }}>
      <QueryState loading={classes.isPending} error={classes.error} onRetry={() => void classes.refetch()}>
        {(classes.data ?? [])
          .filter((c) => (c.statusName ?? 'Active') === 'Active' || picked.includes(c.classId))
          .map((c) => (
            <Toggle key={c.classId} label={c.className} value={picked.includes(c.classId)} onChange={(on) => setPicked((p) => (on ? [...p, c.classId] : p.filter((x) => x !== c.classId)))} />
          ))}
      </QueryState>
      <Muted>Taking a class out also removes its subjects and subject matrix.</Muted>
      <ErrorLine error={save.error} />
      <Button
        title="Save classes"
        disabled={!picked.length}
        loading={save.isPending}
        onPress={() => (removing.length ? confirm('Take these classes out?', removing.map((c) => c.className).join(', '), 'Take out', go) : go())}
      />
    </Panel>
  );
}

function Terms({ scheme, saved }: { scheme: Scheme; saved: Saved }) {
  const today = useSchoolAdminDashboard().data?.today;
  const weighted = scheme.yearCombine === 'WEIGHTED';
  const newTerm = (n: number): TermRow => ({ termId: null, name: `Term ${n}`, start: null, end: null, weight: '', exams: [{ examId: null, name: '', max: '100', weight: '' }] });
  const [terms, setTerms] = useState<TermRow[]>(() =>
    scheme.terms.length
      ? scheme.terms.map((t) => ({
          termId: t.termId, name: t.name, start: t.startDate, end: t.endDate, weight: t.yearWeight == null ? '' : String(t.yearWeight),
          exams: t.exams.map((e) => ({ examId: e.examId, name: e.name, max: String(e.defaultMaxMarks), weight: e.weightPoints === e.defaultMaxMarks ? '' : String(e.weightPoints) })),
        }))
      : [newTerm(1)],
  );
  const problem = termsProblem(terms, weighted);
  const save = useAdminAction(() => api.saveSchemeTerms(scheme.schemeId, toTerms(terms, weighted)));
  const setTerm = (i: number, part: Partial<TermRow>) => setTerms((all) => all.map((t, j) => (j === i ? { ...t, ...part } : t)));
  const setExam = (i: number, k: number, part: Partial<TermRow['exams'][number]>) => setTerm(i, { exams: terms[i].exams.map((e, n) => (n === k ? { ...e, ...part } : e)) });
  const go = () => save.mutate(undefined, { onSuccess: saved });
  const submit = () => {
    const keptTerms = new Set(terms.map((t) => t.termId));
    const keptExams = new Set(terms.flatMap((t) => t.exams.map((e) => e.examId)));
    const dropped = scheme.terms.some((t) => !keptTerms.has(t.termId)) || scheme.terms.flatMap((t) => t.exams).some((e) => !keptExams.has(e.examId));
    if (dropped) confirm('Remove terms or exams?', 'The subject matrix of what you removed goes with it.', 'Save anyway', go);
    else go();
  };
  return (
    <>
      {terms.map((t, i) => (
        <Panel key={i} style={{ gap: 10 }}>
          <Input label={`Term ${i + 1} name`} maxLength={60} value={t.name} onChangeText={(name) => setTerm(i, { name })} />
          {today ? (
            <>
              <DateField label={`Term ${i + 1} from`} value={t.start} onChange={(start) => setTerm(i, { start })} initial={today} />
              <DateField label={`Term ${i + 1} to`} value={t.end} onChange={(end) => setTerm(i, { end })} initial={t.start ?? today} />
            </>
          ) : null}
          {weighted ? <Input label={`Term ${i + 1} weight in the year`} keyboardType="decimal-pad" value={t.weight} onChangeText={(weight) => setTerm(i, { weight })} /> : null}
          {t.exams.map((e, k) => (
            <Panel key={k} style={{ gap: 6 }}>
              <Input label={`Exam ${k + 1} name`} maxLength={60} value={e.name} onChangeText={(name) => setExam(i, k, { name })} />
              <Input label="Maximum marks" keyboardType="decimal-pad" value={e.max} onChangeText={(max) => setExam(i, k, { max })} />
              <Input label="Points toward the term" hint="Blank = the maximum" keyboardType="decimal-pad" value={e.weight} onChangeText={(weight) => setExam(i, k, { weight })} />
              {k > 0 ? (
                <LinkButton
                  title="Move up"
                  onPress={() => {
                    const exams = [...t.exams];
                    [exams[k - 1], exams[k]] = [exams[k], exams[k - 1]];
                    setTerm(i, { exams });
                  }}
                />
              ) : null}
              {t.exams.length > 1 ? <LinkButton title="Remove exam" onPress={() => setTerm(i, { exams: t.exams.filter((_, n) => n !== k) })} /> : null}
            </Panel>
          ))}
          <Muted>Term total: {termTotal(t)} points per subject</Muted>
          <LinkButton title="Add an exam" onPress={() => setTerm(i, { exams: [...t.exams, { examId: null, name: '', max: '10', weight: '' }] })} />
          {terms.length > 1 ? <LinkButton title="Remove term" onPress={() => setTerms((all) => all.filter((_, j) => j !== i))} /> : null}
        </Panel>
      ))}
      <Button title="Add a term" variant="secondary" disabled={terms.length >= 6} onPress={() => setTerms((all) => [...all, newTerm(all.length + 1)])} />
      {problem ? <Muted>{problem}</Muted> : null}
      <ErrorLine error={save.error} />
      <Button title="Save terms and exams" disabled={!!problem} loading={save.isPending} onPress={submit} />
    </>
  );
}

interface SubjectRow { subjectId: number; name: string; on: boolean; order: string; label: string; inTotal: boolean }

function SubjectRows({ scheme, groups, saved }: { scheme: Scheme; groups: { classId: number; className: string; rows: SubjectRow[] }[]; saved: Saved }) {
  const [state, setState] = useState(groups);
  const set = (classId: number, subjectId: number, part: Partial<SubjectRow>) =>
    setState((gs) => gs.map((g) => (g.classId === classId ? { ...g, rows: g.rows.map((r) => (r.subjectId === subjectId ? { ...r, ...part } : r)) } : g)));
  const save = useAdminAction(() =>
    api.saveSchemeSubjects(
      scheme.schemeId,
      state.flatMap((g) =>
        g.rows.filter((r) => r.on).map((r) => ({ classId: g.classId, subjectId: r.subjectId, displayOrder: Math.max(0, Math.round(Number(r.order) || 0)), labelOverride: r.label.trim() || null, includeInTotal: r.inTotal })),
      ),
    ),
  );
  return (
    <>
      {state.map((g) => (
        <Panel key={g.classId} style={{ gap: 8 }}>
          <Heading>{g.className}</Heading>
          {!g.rows.length ? <Muted>No subjects are mapped to this class.</Muted> : null}
          {g.rows.map((r) => (
            <Panel key={r.subjectId} style={{ gap: 6 }}>
              <Toggle label={r.name} value={r.on} onChange={(on) => set(g.classId, r.subjectId, { on })} />
              {r.on ? (
                <>
                  <Input label={`Order of ${r.name}`} keyboardType="number-pad" value={r.order} onChangeText={(order) => set(g.classId, r.subjectId, { order })} />
                  <Input label={`${r.name} printed as`} placeholder={r.name} maxLength={60} value={r.label} onChangeText={(label) => set(g.classId, r.subjectId, { label })} />
                  <Toggle label="Counts in the total" value={r.inTotal} onChange={(inTotal) => set(g.classId, r.subjectId, { inTotal })} />
                </>
              ) : null}
            </Panel>
          ))}
        </Panel>
      ))}
      <ErrorLine error={save.error} />
      <Button title="Save subjects" loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: saved })} />
    </>
  );
}

function Subjects({ scheme, saved }: { scheme: Scheme; saved: Saved }) {
  const mapped = useLookup(['scheme-subjects', scheme.schemeId], () => Promise.all(scheme.classes.map((c) => api.getClassSubjects(c.classId, scheme.academicYearId))), scheme.classes.length > 0);
  if (!scheme.classes.length) return <Muted>Add classes to this scheme first.</Muted>;
  return (
    <QueryState loading={mapped.isPending} error={mapped.error} onRetry={() => void mapped.refetch()}>
      {mapped.data ? (
        <SubjectRows
          scheme={scheme}
          saved={saved}
          groups={scheme.classes.map((c, i) => {
            const have = scheme.subjects.filter((x) => x.classId === c.classId);
            const list = mapped.data[i].map((m) => ({ id: m.subjectId, name: m.subjectName }));
            for (const x of have) if (!list.some((m) => m.id === x.subjectId)) list.push({ id: x.subjectId, name: `${x.subjectName} (no longer mapped)` });
            return {
              classId: c.classId,
              className: c.className,
              rows: list.map((m, k) => {
                const h = have.find((x) => x.subjectId === m.id);
                return { subjectId: m.id, name: m.name, on: !!h || !scheme.subjects.length, order: String(h?.displayOrder ?? k + 1), label: h?.labelOverride ?? '', inTotal: h?.includeInTotal ?? true };
              }),
            };
          })}
        />
      ) : null}
    </QueryState>
  );
}

interface CellDraft { mode: 'MARKS' | 'GRADE'; max: string; weight: string }

/** Which exam covers which subject, one class and one exam at a time. */
function Matrix({ scheme, saved }: { scheme: Scheme; saved: Saved }) {
  const exams = scheme.terms.flatMap((t) => t.exams.map((e) => ({ ...e, label: `${t.name} · ${e.name}` })));
  const [classId, setClass] = useState(scheme.classes[0]?.classId ?? 0);
  const [examId, setExam] = useState(exams[0]?.examId ?? 0);
  const [cells, setCells] = useState<Record<string, CellDraft>>(() =>
    Object.fromEntries(scheme.cells.map((c) => [`${c.examId}|${c.schemeSubjectId}`, { mode: c.entryMode, max: c.maxMarks == null ? '' : String(c.maxMarks), weight: c.weightPoints == null ? '' : String(c.weightPoints) }])),
  );
  const marks = scheme.evaluationMode === 'MARKS';
  const fresh = (): CellDraft => ({ mode: marks ? 'MARKS' : 'GRADE', max: '', weight: '' });
  const subjects = scheme.subjects.filter((s) => s.classId === classId);
  const exam = exams.find((e) => e.examId === examId);
  const toggle = (keys: string[], on: boolean) =>
    setCells((c) => {
      const next = { ...c };
      for (const k of keys) {
        if (!on) delete next[k];
        else next[k] ??= fresh();
      }
      return next;
    });
  const save = useAdminAction(() =>
    api.saveSchemeMatrix(
      scheme.schemeId,
      Object.entries(cells).map(([k, c]): SchemeCell => {
        const [e, s] = k.split('|').map(Number);
        const isMarks = c.mode === 'MARKS';
        return { examId: e, schemeSubjectId: s, entryMode: c.mode, maxMarks: isMarks && c.max !== '' ? Number(c.max) : null, weightPoints: isMarks && c.weight !== '' ? Number(c.weight) : null };
      }),
    ),
  );
  if (!scheme.subjects.length || !exams.length) return <Muted>Add the terms and exams, and the subjects, first.</Muted>;
  const keys = subjects.map((s) => `${examId}|${s.schemeSubjectId}`);
  return (
    <>
      <Select label="Class" value={classId} onChange={setClass} options={scheme.classes.map((c) => ({ value: c.classId, label: c.className }))} />
      <Select label="Exam" value={examId} onChange={setExam} options={exams.map((e) => ({ value: e.examId, label: e.label }))} />
      <LinkButton title="Tick all subjects" onPress={() => toggle(keys, true)} />
      <LinkButton title="Untick all subjects" onPress={() => toggle(keys, false)} />
      <LinkButton title="Tick every exam for this class" onPress={() => toggle(exams.flatMap((e) => subjects.map((s) => `${e.examId}|${s.schemeSubjectId}`)), true)} />
      {subjects.map((s) => {
        const k = `${examId}|${s.schemeSubjectId}`;
        const cell = cells[k];
        const name = s.labelOverride || s.subjectName;
        const set = (part: Partial<CellDraft>) => setCells((c) => ({ ...c, [k]: { ...c[k], ...part } }));
        return (
          <Panel key={s.schemeSubjectId} style={{ gap: 6 }}>
            <Toggle label={name} value={!!cell} onChange={(on) => toggle([k], on)} />
            {cell && marks ? (
              <Select
                label={`${name} entered as`}
                value={cell.mode}
                onChange={(mode) => set(mode === 'GRADE' ? { mode, max: '', weight: '' } : { mode })}
                options={[{ value: 'MARKS', label: 'Marks' }, { value: 'GRADE', label: 'Grade (shown only, never summed)' }]}
              />
            ) : null}
            {cell?.mode === 'MARKS' ? (
              <>
                <Input label={`${name} maximum marks`} placeholder={String(exam?.defaultMaxMarks ?? '')} keyboardType="decimal-pad" value={cell.max} onChangeText={(max) => set({ max })} />
                <Input label={`${name} points`} placeholder={String(exam?.weightPoints ?? '')} keyboardType="decimal-pad" value={cell.weight} onChangeText={(weight) => set({ weight })} />
              </>
            ) : null}
          </Panel>
        );
      })}
      <ErrorLine error={save.error} />
      <Button title="Save subject matrix" loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: saved })} />
    </>
  );
}

function Skills({ scheme, saved }: { scheme: Scheme; saved: Saved }) {
  const [text, setText] = useState<Record<number, string>>(() => Object.fromEntries(scheme.subjects.map((s) => [s.schemeSubjectId, s.skills.map((k) => k.name).join(', ')])));
  const problem = skillsProblem(scheme.subjects.map((s) => ({ name: s.subjectName, text: text[s.schemeSubjectId] ?? '' })));
  const save = useAdminAction(() => api.saveSchemeSkills(scheme.schemeId, scheme.subjects.map((s) => ({ schemeSubjectId: s.schemeSubjectId, skills: parseSkills(text[s.schemeSubjectId] ?? '') }))));
  return (
    <Panel style={{ gap: 12 }}>
      <Muted>Separate skills with commas. Leave a subject blank to grade it as a whole.</Muted>
      {scheme.subjects.map((s) => (
        <Input key={s.schemeSubjectId} label={`${s.className} · ${s.labelOverride || s.subjectName}`} multiline value={text[s.schemeSubjectId] ?? ''} onChangeText={(v) => setText((t) => ({ ...t, [s.schemeSubjectId]: v }))} />
      ))}
      {problem ? <ErrorLine error={problem} /> : null}
      <ErrorLine error={save.error} />
      <Button title="Save skills" disabled={!!problem || !scheme.subjects.length} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: saved })} />
    </Panel>
  );
}

type Tab = 'details' | 'classes' | 'terms' | 'subjects' | 'matrix' | 'skills';

export function SchemeEditor({ schemeId }: { schemeId: number }) {
  const q = useSeed(['scheme', schemeId], () => api.getScheme(schemeId));
  const [tab, setTab] = useState<Tab>('details');
  // bumped after every save, so the form starts again from the server's answer (new terms then carry their ids)
  const [revision, setRevision] = useState(0);
  const s = q.data;
  const saved = (next: Scheme) => {
    q.set(next);
    setRevision((r) => r + 1);
  };
  const tabs: { value: Tab; label: string }[] = [
    { value: 'details', label: 'Details' },
    { value: 'classes', label: 'Classes' },
    { value: 'terms', label: 'Terms and exams' },
    { value: 'subjects', label: 'Subjects' },
    { value: 'matrix', label: 'Subject matrix' },
  ];
  if (s && (s.evaluationMode === 'GRADES' || s.cells.some((c) => c.entryMode === 'GRADE'))) tabs.push({ value: 'skills', label: 'Skills' });
  const Body = { details: SchemeDetails, classes: Classes, terms: Terms, subjects: Subjects, matrix: Matrix, skills: Skills }[tab] as (p: { scheme: Scheme; saved: Saved }) => React.ReactNode;
  return (
    <QueryState loading={q.isPending} error={q.error} onRetry={() => void q.refetch()}>
      {s ? (
        <>
          <Heading>{s.schemeName}</Heading>
          {s.warnings.map((w) => (
            <Muted key={w}>⚠ {w}</Muted>
          ))}
          <Select label="Part of the scheme" value={tab} onChange={setTab} options={tabs} />
          <Body key={`${tab}-${revision}`} scheme={s} saved={saved} />
        </>
      ) : null}
    </QueryState>
  );
}
