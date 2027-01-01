import { useState } from 'react';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { useSeed } from '../exams/parts';
import { Heading, Toggle, useLookup } from '../people/parts';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { useUnsaved, useYearPick, YearSelect } from './parts';
import { flip, plural, toSubjectDraft, toSubjectRequest, type SubjectDraft } from './rules';

function Editor({ data, saved, onDirty, onSaved }: { data: api.YearClassSubjects; saved: boolean; onDirty: (d: boolean) => void; onSaved: (d: api.YearClassSubjects) => void }) {
  const [draft, setDraft] = useState(() => toSubjectDraft(data));
  const [open, setOpen] = useState<number | null>(null);
  const key = (d: SubjectDraft) => JSON.stringify(toSubjectRequest(d));
  const clean = key(toSubjectDraft(data));
  const dirty = key(draft) !== clean;
  const change = (next: SubjectDraft) => {
    setDraft(next);
    onDirty(key(next) !== clean);
  };
  const exception = (sectionId: number, kind: 'extra' | 'notTaught', id: number, on: boolean) =>
    change({ ...draft, sections: draft.sections.map((s) => (s.sectionId === sectionId ? { ...s, [kind]: flip(s[kind], id, on) } : s)) });
  const save = useAdminAction(() => api.saveYearSubjects(data.academicYearId, data.classId, toSubjectRequest(draft)));
  const locked = data.isClosed;
  return (
    <>
      {data.subjects.length ? null : <Muted>There are no subjects yet. Add them under Subjects, then come back.</Muted>}
      <Panel style={{ gap: 4 }}>
        <Muted>
          {plural(draft.mapped.length, 'subject')} for {data.className} in {data.yearName}
        </Muted>
        {data.subjects.map((s) => {
          const on = draft.mapped.includes(s.subjectId);
          return (
            <Panel key={s.subjectId} style={{ padding: 0, elevation: 0, shadowOpacity: 0 }}>
              <Toggle
                label={`${s.subjectName}${s.isActive ? '' : ' (inactive)'}`}
                value={on}
                disabled={locked || (!on && !s.isActive) || (on && s.inUse > 0)}
                onChange={(v) => change({ ...draft, mapped: flip(draft.mapped, s.subjectId, v) })}
              />
              {s.inUseText ? <Muted>In use: {s.inUseText}</Muted> : null}
            </Panel>
          );
        })}
      </Panel>
      {data.sections.length ? <Heading>Sections that differ</Heading> : null}
      {data.sections.map((sec) => {
        const d = draft.sections.find((s) => s.sectionId === sec.sectionId);
        if (!d) return null;
        const count = draft.mapped.filter((id) => !d.notTaught.includes(id)).length + d.extra.filter((id) => !draft.mapped.includes(id)).length;
        return (
          <Panel key={sec.sectionId} style={{ gap: 4 }}>
            <LinkButton title={`Section ${sec.sectionName}: ${plural(count, 'subject')} ${open === sec.sectionId ? '▲' : '▼'}`} onPress={() => setOpen(open === sec.sectionId ? null : sec.sectionId)} />
            {open === sec.sectionId ? (
              <>
                <Muted>Also taught here</Muted>
                {data.subjects
                  .filter((s) => !draft.mapped.includes(s.subjectId) && s.isActive)
                  .map((s) => (
                    <Toggle key={s.subjectId} label={`Also ${s.subjectName} in ${sec.sectionName}`} value={d.extra.includes(s.subjectId)} disabled={locked} onChange={(v) => exception(sec.sectionId, 'extra', s.subjectId, v)} />
                  ))}
                <Muted>Not taught here</Muted>
                {data.subjects
                  .filter((s) => draft.mapped.includes(s.subjectId))
                  .map((s) => {
                    const off = d.notTaught.includes(s.subjectId);
                    const used = sec.inUseSubjectIds.includes(s.subjectId);
                    return (
                      <Toggle
                        key={s.subjectId}
                        label={`No ${s.subjectName} in ${sec.sectionName}${used ? ' (in use)' : ''}`}
                        value={off}
                        disabled={locked || (!off && used)}
                        onChange={(v) => exception(sec.sectionId, 'notTaught', s.subjectId, v)}
                      />
                    );
                  })}
              </>
            ) : null}
          </Panel>
        );
      })}
      <ErrorLine error={save.error} />
      {saved && !dirty ? <Muted>Saved.</Muted> : null}
      {!data.classOffered ? <Muted>This class is not offered in this year.</Muted> : null}
      {locked ? null : (
        <Button
          title="Save subjects"
          disabled={!dirty || !data.classOffered}
          loading={save.isPending}
          onPress={() =>
            save.mutate(undefined, {
              onSuccess: (s) => {
                onDirty(false);
                onSaved(s);
              },
            })
          }
        />
      )}
    </>
  );
}

export function AdminClassSubjects() {
  const pick = useYearPick();
  const yearId = pick.year?.academicYearId;
  const offered = useLookup(['setup-classes', yearId], () => api.getClasses(yearId!), yearId !== undefined);
  const [picked, setPicked] = useState<number | null>(null);
  const classId = offered.data?.find((c) => c.classId === picked)?.classId ?? offered.data?.[0]?.classId;
  const data = useSeed(['setup-subjects', yearId ?? 0, classId ?? 0], () => api.getYearSubjects(yearId!, classId!), yearId !== undefined && classId !== undefined);
  const [dirty, setDirty] = useState(false);
  const [savedKey, setSavedKey] = useState('');
  const { ask, onBack } = useUnsaved(dirty);
  const change = (go: () => void) =>
    ask(() => {
      setDirty(false);
      go();
    });
  return (
    <AppScreen header={<PageHeader back onBack={onBack} title="Class subjects" />}>
      <YearSelect pick={{ ...pick, pick: (id) => change(() => pick.pick(id)) }} />
      <Select label="Class" value={classId ?? null} options={(offered.data ?? []).map((c) => ({ value: c.classId, label: c.className }))} onChange={(id) => change(() => setPicked(id))} emptyText="No class is offered in this year." />
      {classId === undefined ? null : (
        <QueryState loading={data.isPending} error={data.error} onRetry={() => void data.refetch()}>
          {data.data ? (
            <Editor
              key={`${data.data.academicYearId}-${data.data.classId}-${data.dataUpdatedAt}`}
              data={data.data}
              saved={savedKey === `${yearId}-${classId}`}
              onDirty={setDirty}
              onSaved={(d) => {
                setSavedKey(`${d.academicYearId}-${d.classId}`);
                data.set(d);
              }}
            />
          ) : null}
        </QueryState>
      )}
    </AppScreen>
  );
}
