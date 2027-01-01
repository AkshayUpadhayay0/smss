import { useState } from 'react';
import * as api from '../../../api/adminExams';
import type { ScheduleScheme } from '../../../api/adminExams';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { QueryState } from '../../../components/QueryState';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, useSchoolAdminDashboard } from '../people/parts';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { useSeed } from './parts';

interface Draft { date: string | null; classDates: Record<number, string> }

function SchemeDates({ scheme, today, saved }: { scheme: ScheduleScheme; today: string; saved: (s: ScheduleScheme) => void }) {
  const [draft, setDraft] = useState<Record<number, Draft>>(() =>
    Object.fromEntries(scheme.exams.map((e) => [e.examId, { date: e.examDate ?? null, classDates: Object.fromEntries(e.classDates.map((c) => [c.classId, c.examDate])) }])),
  );
  const [perClass, setPerClass] = useState<number | null>(null);
  const set = (id: number, part: Partial<Draft>) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...part } }));
  const save = useAdminAction(() =>
    api.saveSchedule({
      schemeId: scheme.schemeId,
      exams: scheme.exams.map((e) => ({
        examId: e.examId,
        examDate: draft[e.examId].date,
        classDates: Object.entries(draft[e.examId].classDates).filter(([, v]) => !!v).map(([k, v]) => ({ classId: Number(k), examDate: v })),
      })),
    }),
  );
  return (
    <>
      <Heading>{scheme.schemeName}</Heading>
      <Muted>
        {scheme.academicYearName} · {scheme.classNames.join(', ') || 'no classes yet'}
      </Muted>
      {scheme.exams.map((e) => {
        const d = draft[e.examId];
        const differing = Object.values(d.classDates).filter(Boolean).length;
        return (
          <Panel key={e.examId} style={{ gap: 8 }}>
            <DateField label={`${e.termName} · ${e.examName}`} value={d.date} onChange={(date) => set(e.examId, { date })} initial={today} />
            {d.date ? <LinkButton title="Clear date" onPress={() => set(e.examId, { date: null })} /> : null}
            {scheme.classes.length ? (
              <LinkButton title={perClass === e.examId ? 'Hide class dates' : `Different for a class${differing ? ` (${differing})` : ''}`} onPress={() => setPerClass(perClass === e.examId ? null : e.examId)} />
            ) : null}
            {perClass === e.examId
              ? scheme.classes.map((c) => (
                  <Panel key={c.classId} style={{ gap: 4 }}>
                    <DateField label={`${e.examName}: ${c.className}`} value={d.classDates[c.classId] ?? null} onChange={(v) => set(e.examId, { classDates: { ...d.classDates, [c.classId]: v } })} initial={d.date ?? today} />
                    {d.classDates[c.classId] ? <LinkButton title={`Same date for ${c.className}`} onPress={() => set(e.examId, { classDates: { ...d.classDates, [c.classId]: '' } })} /> : null}
                  </Panel>
                ))
              : null}
          </Panel>
        );
      })}
      <ErrorLine error={save.error} />
      <Button title={`Save dates of ${scheme.schemeName}`} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: saved })} />
    </>
  );
}

export function AdminExamSchedule() {
  const today = useSchoolAdminDashboard().data?.today;
  const list = useSeed(['schedule'], api.getSchedule);
  return (
    <AppScreen header={<PageHeader back title="Exam schedule" />} onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length ? null : { title: 'No exams are set up yet.', message: 'Create a report scheme first.' }}>
        {today
          ? list.data?.map((s) => <SchemeDates key={s.schemeId} scheme={s} today={today} saved={(x) => list.set((list.data ?? []).map((o) => (o.schemeId === x.schemeId ? x : o)))} />)
          : null}
      </QueryState>
    </AppScreen>
  );
}
