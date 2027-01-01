import { useState } from 'react';
import { getMarksContext, type MarksRow } from '../../../api/adminExams';
import { Select } from '../../../components/Select';
import { useLookup } from '../people/parts';
import { distinct } from './rules';

/** Scheme and section, from what the marks context lists. Used by the class report and by results. */
export function useSchemeSection() {
  const context = useLookup(['marks-context'], getMarksContext);
  const rows = context.data?.rows ?? [];
  const options = distinct(rows, (r) => `${r.schemeId}|${r.sectionId}`);
  const [chosen, setChosen] = useState<{ schemeId: number; sectionId: number } | null>(null);
  const row: MarksRow | undefined = options.find((r) => r.schemeId === chosen?.schemeId && r.sectionId === chosen?.sectionId) ?? options[0];
  const schemes = distinct(options, (r) => r.schemeId);
  const picker = row ? (
    <>
      {schemes.length > 1 ? (
        <Select label="Report scheme" value={row.schemeId} onChange={(v) => setChosen(options.find((r) => r.schemeId === v) ?? null)} options={schemes.map((r) => ({ value: r.schemeId, label: r.schemeName }))} />
      ) : null}
      <Select
        label="Section"
        value={row.sectionId}
        onChange={(v) => setChosen({ schemeId: row.schemeId, sectionId: v })}
        options={options.filter((r) => r.schemeId === row.schemeId).map((r) => ({ value: r.sectionId, label: `${r.className} ${r.sectionName}` }))}
      />
    </>
  ) : null;
  const terms = distinct(rows.filter((r) => r.schemeId === row?.schemeId), (r) => r.termId).sort((a, b) => a.termId - b.termId);
  return { context, row, terms, picker };
}
