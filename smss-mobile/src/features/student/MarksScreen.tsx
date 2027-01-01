import { useState } from 'react';
import type { MarkResult } from '../../api/student';
import { Chip } from '../../components/Chip';
import { palette } from '../../components/look/theme';
import { AppScreen } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Segmented } from '../../components/Segmented';
import { Text } from '../../components/Text';
import { formatFull } from '../../lib/dates';
import { formatMarks } from '../../lib/format';
import { useIsOpen } from '../lock/queries';
import { useExamSchedule, useMarks, useReportCards } from './queries';
import { useChildId } from './source';
import { ResultLine } from './ReportCardsScreen';
import { EmptyPanel, Line, SectionTitle, StudentHeader, useTitle } from './ui';
import { YearBanner } from './YearBanner';

export function MarkLine({ mark: m }: { mark: MarkResult }) {
  return (
    <Line
      title={`${m.subjectName} · ${m.title}`}
      subtitle={`${m.assessmentTypeName} · ${formatFull(m.testDate)}`}
      right={
        m.isAbsent || m.obtainedMarks === null ? (
          <Chip label="Absent" tone="danger" icon="user-x" />
        ) : (
          <Text variant="heading" color={palette.ink} accessibilityLabel={`${formatMarks(m.obtainedMarks)} out of ${formatMarks(m.maxMarks)}`}>
            {formatMarks(m.obtainedMarks)} / {formatMarks(m.maxMarks)}
          </Text>
        )
      }
    />
  );
}

export const newestFirst = (marks: readonly MarkResult[]) => [...marks].sort((a, b) => b.testDate.localeCompare(a.testDate) || b.assessmentId - a.assessmentId);

/** A student's own test marks and published exam results. Deliberately NO average or comparison worked out in the app. */
export function StudentMarks() {
  const title = useTitle();
  const open = useIsOpen();
  const child = !!useChildId();
  const [picked, setTab] = useState<'tests' | 'exams'>('tests');
  const tab = child ? 'exams' : picked;
  const marks = useMarks();
  const schedule = useExamSchedule();
  const cards = useReportCards(open('EXAMINATIONS') && tab === 'exams');
  const list = newestFirst(marks.data ?? []);
  const active = tab === 'exams' ? cards : marks;
  return (
    <AppScreen header={<StudentHeader title={title('results')} subtitle={child ? 'Exams' : 'Tests and exams'} />} onRefresh={() => void active.refetch()} refreshing={active.isRefetching}>
      <YearBanner />
      {!child && open('EXAMINATIONS') ? <Segmented value={tab} onChange={setTab} options={[{ value: 'tests', label: 'Tests' }, { value: 'exams', label: 'Exams' }]} /> : null}
      <QueryState loading={active.isPending} error={active.error} onRetry={() => void active.refetch()}>
        {tab === 'tests' ? (
          <>
            {list.length === 0 ? <EmptyPanel title="No test results yet" message="Marks show here after your teacher adds them." /> : null}
            {list.map((m) => (
              <MarkLine key={m.assessmentId} mark={m} />
            ))}
          </>
        ) : (
          <>
            {child && schedule.data?.length ? <SectionTitle>Exam dates</SectionTitle> : null}
            {(schedule.data ?? []).flatMap((s) =>
              s.exams.map((e) => (
                <Line key={s.schemeName + e.termName + e.examName} icon="edit-3" color={palette.violet} title={`${e.termName} · ${e.examName}`} subtitle={`${s.schemeName} · ${e.examDate ? formatFull(e.examDate) : 'date to be announced'}`} />
              )),
            )}
            {child ? <SectionTitle>Results</SectionTitle> : null}
            {(cards.data ?? []).length === 0 ? <EmptyPanel title="No exam results yet" message="Published exam results show here." /> : null}
            {(cards.data ?? []).map((c) => (
              <ResultLine key={c.publicationId} card={c} />
            ))}
          </>
        )}
      </QueryState>
    </AppScreen>
  );
}
