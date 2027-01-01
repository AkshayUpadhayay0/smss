import type { MyReportCard } from '../../api/student';
import { reportCardPdf } from '../../api/student';
import { reportCardPdfPath } from '../../api/family';
import { AppScreen } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { formatFull } from '../../lib/dates';
import { useReportCards, useStudentYear } from './queries';
import { useChildId } from './source';
import { YearBanner } from './YearBanner';
import { DownloadButton, EmptyPanel, Line, StudentHeader, useTitle } from './ui';

const RESULT: Record<string, string> = { PASS: 'Passed', FAIL: 'Failed', INCOMPLETE: 'Incomplete' };

/** One published result; the same line on the Results tab and on My report cards. */
export function ResultLine({ card, pdf }: { card: MyReportCard; pdf?: boolean }) {
  const kid = useChildId();
  const score = [card.percent !== null ? `${card.percent}%` : null, card.grade ? `Grade ${card.grade}` : null, card.rank ? `Rank ${card.rank}` : null].filter(Boolean).join(' · ');
  return (
    <Line
      icon="award"
      color="#0E7490"
      title={`${card.schemeName}${card.termName ? ` · ${card.termName}` : ''}`}
      subtitle={[RESULT[card.result] ?? card.result, score, `Published ${formatFull(card.publishedAt.slice(0, 10))}`].filter(Boolean).join(' · ')}
    >
      {pdf ? <DownloadButton title="Download report card" path={kid ? reportCardPdfPath(kid, card.publicationId) : reportCardPdf(card.publicationId)} fileName={`report-card-${card.publicationId}.pdf`} /> : null}
    </Line>
  );
}

export function StudentReportCards() {
  const title = useTitle();
  const cards = useReportCards();
  const year = useStudentYear().data;
  const list = cards.data ?? [];
  return (
    <AppScreen header={<StudentHeader title={title('report cards')} subtitle={year?.academicYearName ? `Academic year ${year.academicYearName}` : null} />} onRefresh={() => void cards.refetch()} refreshing={cards.isRefetching}>
      <YearBanner warningOnly />
      <QueryState loading={cards.isPending} error={cards.error} onRetry={() => void cards.refetch()}>
        {list.length === 0 ? <EmptyPanel title="No report cards yet" message="Report cards show here when the school publishes them." /> : null}
        {list.map((c) => (
          <ResultLine key={c.publicationId} card={c} pdf />
        ))}
      </QueryState>
    </AppScreen>
  );
}
