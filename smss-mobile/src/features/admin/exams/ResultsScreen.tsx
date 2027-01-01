import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminExams';
import type { BulkPart, Publication, PublishBody, ResultPreview, Scope } from '../../../api/adminExams';
import { ApiError, messageOf } from '../../../api/errors';
import { Button } from '../../../components/Button';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { openFile } from '../../../lib/attachments';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, ListItem, useLookup } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';
import { FileLink } from './parts';
import { useSchemeSection } from './pick';
import { RESULT_LABEL } from './rules';

const some = (list: { name: string }[]) => list.slice(0, 10).map((x) => x.name).join(', ') + (list.length > 10 ? ` and ${list.length - 10} more` : '');
const file = (s: string) => s.replace(/[\\/:*?"<>| ]+/g, '-');

/** Every card of a version as one PDF; over the server's limit it answers with the roll ranges to take instead. */
function AllCards({ v }: { v: Publication }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parts, setParts] = useState<BulkPart[]>([]);
  async function open(part?: BulkPart) {
    setBusy(true);
    setError(null);
    try {
      const name = file(`ReportCards_${v.className}${v.sectionName}_${v.termName ?? 'Year'}_v${v.version}${part ? `_rolls_${part.fromRoll}-${part.toRoll}` : ''}.pdf`);
      await openFile(api.bulkPdfPath(v.publicationId), name, 'POST', part ? { fromRoll: part.fromRoll, toRoll: part.toRoll } : {});
    } catch (e) {
      setError(messageOf(e));
      const data = e instanceof ApiError ? (e.data as { parts?: BulkPart[] } | null) : null;
      if (data?.parts?.length) setParts(data.parts);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <LinkButton title={busy ? 'Preparing…' : `All cards of v${v.version} (PDF)`} disabled={busy} onPress={() => void open()} />
      <ErrorLine error={error} />
      {parts.map((p) => (
        <LinkButton key={p.fromRoll} title={`Roll ${p.fromRoll} to ${p.toRoll} (${p.count})`} disabled={busy} onPress={() => void open(p)} />
      ))}
    </>
  );
}

function Cards({ v }: { v: Publication }) {
  const q = useLookup(['publication', v.publicationId], () => api.getPublication(v.publicationId));
  return (
    <QueryState loading={q.isPending} error={q.error} onRetry={() => void q.refetch()}>
      {q.data?.excluded.length ? <Muted>Left out: {some(q.data.excluded)}.</Muted> : null}
      {q.data?.cards.map((c) => (
        <View key={c.studentId}>
          <Muted>
            {c.rollNumber} · {c.name} · {RESULT_LABEL[c.result]}
          </Muted>
          <FileLink title={`Card of ${c.name} (PDF)`} path={api.cardPdfPath(v.publicationId, c.studentId)} fileName={`ReportCard_${c.admissionNumber}_v${v.version}.pdf`} />
        </View>
      ))}
    </QueryState>
  );
}

function Publish({ p }: { p: ResultPreview }) {
  const publish = useAdminAction((body: PublishBody) => api.publishResults(body));
  const left = p.students.filter((s) => s.result === 'INCOMPLETE');
  function send(body: PublishBody) {
    publish.mutate(body, {
      onError: (e) => {
        const data = e instanceof ApiError ? (e.data as { needsConfirmation?: boolean; reason?: string } | null) : null;
        if (!data?.needsConfirmation) return;
        const attendance = data.reason === 'ATTENDANCE';
        confirm(attendance ? 'Attendance days not marked' : 'Publish without these students?', messageOf(e), 'Publish anyway', () =>
          send({ ...body, confirmExcluded: body.confirmExcluded || !attendance, acknowledgeAttendance: body.acknowledgeAttendance || attendance }),
        );
      },
    });
  }
  const ask = () => {
    const lines = [`Publish ${p.className} ${p.sectionName}, ${p.termName ?? 'whole year'}, as version ${(p.current?.version ?? 0) + 1}?`];
    if (left.length) lines.push(`Left out because the result is incomplete: ${some(left)}.`);
    if (p.unmarkedDates.length) lines.push(`Attendance was not marked on ${p.unmarkedDates.length} school day(s).`);
    confirm('Publish report cards', lines.join(' '), 'Publish', () =>
      send({ schemeId: p.schemeId, sectionId: p.sectionId, scope: p.scope, termId: p.termId ?? null, note: null, confirmExcluded: left.length > 0, acknowledgeAttendance: p.unmarkedDates.length > 0 }),
    );
  };
  return (
    <>
      {publish.data?.publication ? <Muted>Published version {publish.data.publication.version}.</Muted> : null}
      <ErrorLine error={publish.error && !(publish.error instanceof ApiError && publish.error.data) ? publish.error : null} />
      {p.canPublish ? <Button title={p.current ? 'Publish new version' : 'Publish'} disabled={left.length === p.students.length} loading={publish.isPending} onPress={ask} /> : null}
    </>
  );
}

function Results({ schemeId, sectionId, terms }: { schemeId: number; sectionId: number; terms: { termId: number; termName: string }[] }) {
  // 0 = the whole year
  const [termId, setTerm] = useState(terms[0]?.termId ?? 0);
  const [open, setOpen] = useState(0);
  const scope: Scope = termId ? 'TERM' : 'YEAR';
  const preview = useLookup(['results', schemeId, sectionId, termId], () => api.getResultPreview(schemeId, sectionId, scope, termId || null));
  const versions = useLookup(['publications', schemeId, sectionId], () => api.getPublications(schemeId, sectionId));
  const p = preview.data;
  const left = (p?.students ?? []).filter((s) => s.result === 'INCOMPLETE');
  return (
    <>
      <Select label="Results for" value={termId} onChange={setTerm} options={[...terms.map((t) => ({ value: t.termId, label: t.termName })), { value: 0, label: 'Whole year' }]} />
      <QueryState loading={preview.isPending} error={preview.error} onRetry={() => void preview.refetch()}>
        {p ? (
          <>
            {!p.templateAvailable ? <ErrorLine error={`${p.templateMessage} Choose another design in Report card settings.`} /> : null}
            {p.unlockedTerms.length ? <Muted>Lock the term first (in Class report). Not locked: {p.unlockedTerms.join(', ')}.</Muted> : null}
            {left.length ? <Muted>{left.length} student(s) get no card in this version, their results are incomplete: {some(left)}.</Muted> : null}
            {p.unmarkedDates.length ? <Muted>Attendance was not marked on {p.unmarkedDates.length} school day(s); they are not counted.</Muted> : null}
            <Muted>{p.current ? `Published now: v${p.current.version} · ${formatFull(p.current.publishedAt.slice(0, 10))} · ${p.current.studentCount} cards` : 'Nothing published yet for this selection.'}</Muted>
            <Publish key={termId} p={p} />
            {p.students.map((s) => (
              <Panel key={s.studentId} style={{ gap: 2 }}>
                <Text variant="label" weight="bold">
                  {s.rollNumber} · {s.name}
                </Text>
                <Muted>
                  {RESULT_LABEL[s.result]}
                  {p.mode === 'MARKS' && s.result !== 'INCOMPLETE' ? ` · ${s.obtained} / ${s.outOf} · ${s.percent?.toFixed(2) ?? '—'}%` : ''}
                  {s.grade ? ` · ${s.grade}` : ''}
                  {p.showRank && s.rank ? ` · rank ${s.rank}` : ''}
                </Muted>
                {s.failedSubjects.length ? <Muted>Failed: {s.failedSubjects.join(', ')}</Muted> : null}
                {p.canDownloadDraft ? <FileLink title={`Draft card of ${s.name}`} path={api.draftPdfPath(p.schemeId, p.sectionId, p.scope, p.termId ?? null, s.studentId)} fileName={`ReportCard_DRAFT_${s.name}.pdf`} /> : null}
              </Panel>
            ))}
          </>
        ) : null}
      </QueryState>
      <Heading>Published versions</Heading>
      <QueryState loading={versions.isPending} error={versions.error} onRetry={() => void versions.refetch()}>
        {versions.data && !versions.data.length ? <Muted>No version has been published for this section yet.</Muted> : null}
        {versions.data?.map((v) => (
          <Panel key={v.publicationId} style={{ gap: 4 }}>
            <ListItem
              title={`v${v.version} · ${v.termName ?? 'Whole year'}`}
              lines={[v.status === 'PUBLISHED' ? 'Current' : 'Superseded', `${formatFull(v.publishedAt.slice(0, 10))} · ${v.studentCount} cards${v.excludedCount ? ` · ${v.excludedCount} left out` : ''}`, v.note]}
            />
            <AllCards v={v} />
            <LinkButton title={open === v.publicationId ? 'Hide cards' : `Cards of v${v.version}`} onPress={() => setOpen(open === v.publicationId ? 0 : v.publicationId)} />
            {open === v.publicationId ? <Cards v={v} /> : null}
          </Panel>
        ))}
      </QueryState>
    </>
  );
}

export function AdminResults() {
  const { context, row, terms, picker } = useSchemeSection();
  return (
    <AppScreen header={<PageHeader back title="Results and publish" />}>
      <QueryState loading={context.isPending} error={context.error} onRetry={() => void context.refetch()} empty={row ? null : { title: 'No section to show yet.' }}>
        {row ? (
          <>
            <Panel style={{ gap: 12 }}>{picker}</Panel>
            <Results key={`${row.schemeId}-${row.sectionId}`} schemeId={row.schemeId} sectionId={row.sectionId} terms={terms} />
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
