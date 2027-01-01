import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminExams';
import type { Scheme, SchemeItem, SchemePreset } from '../../../api/adminExams';
import { getAcademicYears } from '../../../api/adminDaily';
import { getClasses } from '../../../api/adminPeople';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, ListItem, Toggle, useLookup } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { SchemeDetails, SchemeEditor } from './SchemeEditor';
import { splitYear } from './rules';

/** Preset, classes, term dates: the server builds the rest (scale, terms, exams, subjects, matrix, skills) in one call. */
function FromPresetForm({ done }: { done: (s: Scheme) => void }) {
  const years = useLookup(['years'], getAcademicYears);
  const presets = useLookup(['scheme-presets'], api.getSchemePresets);
  const templates = useLookup(['templates'], api.getTemplates);
  const [chosenYear, setYear] = useState<number | null>(null);
  const [preset, setPreset] = useState<SchemePreset | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [name, setName] = useState('');
  const [template, setTemplate] = useState('');
  const [rank, setRank] = useState(false);
  const [rounding, setRounding] = useState('ROUND_HALF_UP');
  const [subjectPass, setSubjectPass] = useState('33');
  const [overallPass, setOverallPass] = useState('33');
  const [typedDates, setDates] = useState<Record<number, { startDate?: string; endDate?: string }>>({});
  const active = (years.data ?? []).filter((y) => (y.statusName ?? 'Active') === 'Active');
  const year = active.find((y) => y.academicYearId === chosenYear) ?? active.find((y) => y.isCurrent) ?? active[0];
  const classes = useLookup(['classes', year?.academicYearId], () => getClasses(year!.academicYearId), !!year);
  // the default: the year split evenly into the preset's terms
  const endDate = year?.endDate;
  const split = preset && year?.startDate && endDate ? splitYear(year.startDate, endDate, preset.terms.length) : [];
  const dates = (preset?.terms ?? []).map((_, i) => ({ startDate: typedDates[i]?.startDate ?? split[i]?.startDate ?? '', endDate: typedDates[i]?.endDate ?? split[i]?.endDate ?? '' }));
  const marks = preset?.evaluationMode === 'MARKS';
  const title = name || (preset && year ? `${preset.name} ${year.yearName}`.slice(0, 80) : '');
  const ready = !!preset && !!year && picked.length > 0 && !!title.trim() && !!template && dates.every((d) => d.startDate && d.endDate && d.endDate >= d.startDate);
  const create = useAdminAction(() =>
    api.schemeFromPreset({
      presetCode: preset!.code, academicYearId: year!.academicYearId, schemeName: title.trim(), classIds: picked, termDates: dates, templateKey: template, showRank: rank,
      ...(marks ? { percentageRounding: rounding, subjectPassPercent: Number(subjectPass), overallPassPercent: Number(overallPass) } : {}),
    }),
  );
  return (
    <>
      <Panel style={{ gap: 12 }}>
        <Select
          label="Academic year"
          value={year?.academicYearId ?? null}
          onChange={(v) => {
            setYear(v);
            setPicked([]);
            setDates({});
          }}
          options={active.map((y) => ({ value: y.academicYearId, label: y.yearName + (y.isCurrent ? ' (current)' : '') }))}
        />
        <Select
          label="Kind of report card"
          value={preset?.code ?? null}
          onChange={(code) => {
            const p = presets.data!.find((x) => x.code === code)!;
            setPreset(p);
            setTemplate(p.templateKey);
            setRank(p.showRank);
            setDates({});
          }}
          options={(presets.data ?? []).map((p) => ({ value: p.code, label: p.name }))}
        />
        <ErrorLine error={presets.error ?? years.error ?? templates.error} />
        {preset ? (
          <Muted>
            {preset.description} {preset.terms.map((t) => `${t.name}: ${t.exams.map((e) => `${e.name} ${e.maxMarks}`).join(' + ')}`).join('; ')}. Grade scale: {preset.scaleName}.
          </Muted>
        ) : null}
      </Panel>
      <Heading>Classes</Heading>
      <Panel style={{ gap: 4 }}>
        {(classes.data ?? [])
          .filter((c) => (c.statusName ?? 'Active') === 'Active')
          .map((c) => (
            <Toggle key={c.classId} label={c.className} value={picked.includes(c.classId)} onChange={(on) => setPicked((p) => (on ? [...p, c.classId] : p.filter((x) => x !== c.classId)))} />
          ))}
        <ErrorLine error={classes.error} />
        <Muted>Every subject mapped to the class is added. A class can be in one scheme per year.</Muted>
      </Panel>
      {preset ? (
        <Panel style={{ gap: 12 }}>
          <Input label="Scheme name" maxLength={80} value={title} onChangeText={setName} />
          <Select
            label="Card layout"
            value={template}
            onChange={setTemplate}
            options={(templates.data ?? []).filter((t) => t.modes.includes(preset.evaluationMode)).map((t) => ({ value: t.key, label: t.name + (t.implemented ? '' : ' (printing comes later)') }))}
          />
          {marks ? (
            <>
              <Select label="Percentage rounding" value={rounding} onChange={setRounding} options={[{ value: 'ROUND_HALF_UP', label: 'Round' }, { value: 'TRUNCATE', label: 'Cut off' }]} />
              <Input label="Pass mark per subject (%)" keyboardType="decimal-pad" value={subjectPass} onChangeText={setSubjectPass} />
              <Input label="Pass mark overall (%)" keyboardType="decimal-pad" value={overallPass} onChangeText={setOverallPass} />
            </>
          ) : null}
          <Toggle label="Show rank on the card" value={rank} onChange={setRank} />
          {year?.startDate
            ? preset.terms.map((t, i) => (
                <View key={t.name} style={{ gap: 8 }}>
                  <DateField label={`${t.name} from`} value={dates[i].startDate || null} onChange={(v) => setDates((d) => ({ ...d, [i]: { ...d[i], startDate: v } }))} initial={year.startDate!} />
                  <DateField label={`${t.name} to`} value={dates[i].endDate || null} onChange={(v) => setDates((d) => ({ ...d, [i]: { ...d[i], endDate: v } }))} initial={year.startDate!} />
                </View>
              ))
            : null}
        </Panel>
      ) : null}
      <ErrorLine error={create.error} />
      <Button title="Create scheme" disabled={!ready} loading={create.isPending} onPress={() => create.mutate(undefined, { onSuccess: done })} />
    </>
  );
}

export function AdminSchemes() {
  const [openId, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState<'preset' | 'blank' | null>(null);
  const [year, setYear] = useState('');
  const close = useCallback(() => {
    setOpen(null);
    setAdding(null);
  }, []);
  useCloseOnBack(openId !== null || !!adding, close);
  const list = useLookup(['schemes'], api.getSchemes);
  const clone = useAdminAction((id: number) => api.cloneScheme(id));
  const drop = useAdminAction((id: number) => api.deleteScheme(id));
  const opened = (s: Scheme) => {
    setAdding(null);
    setOpen(s.schemeId);
  };
  const years = [...new Set((list.data ?? []).map((s) => s.academicYearName))];
  const shownYear = year || years[0] || '';
  const line = (s: SchemeItem) => `${s.evaluationMode === 'MARKS' ? 'Marks' : 'Grades only'} · ${s.termCount} term(s) · ${s.examCount} exam(s) · ${s.subjectCount} subject(s)`;
  return (
    <AppScreen header={<PageHeader back title="Report schemes" />} onRefresh={openId === null && !adding ? () => void list.refetch() : undefined} refreshing={list.isRefetching}>
      {openId !== null ? (
        <>
          <SchemeEditor schemeId={openId} />
          <Button title="Back to schemes" variant="ghost" onPress={close} />
        </>
      ) : adding ? (
        <>
          {adding === 'preset' ? <FromPresetForm done={opened} /> : <SchemeDetails scheme={null} saved={opened} />}
          <Button title="Cancel" variant="ghost" onPress={close} />
        </>
      ) : (
        <>
          <Button title="New from a preset" icon="plus" onPress={() => setAdding('preset')} />
          <Button title="Blank scheme" variant="secondary" onPress={() => setAdding('blank')} />
          {years.length > 1 ? <Select label="Academic year" value={shownYear} onChange={setYear} options={years.map((y) => ({ value: y, label: y }))} /> : null}
          <ErrorLine error={clone.error ?? drop.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length ? null : { title: 'No report schemes yet.' }}>
            {(list.data ?? [])
              .filter((s) => s.academicYearName === shownYear)
              .map((s) => (
                <View key={s.schemeId}>
                  <ListItem title={s.schemeName} lines={[s.classNames.join(', ') || 'No classes yet', line(s)]} onPress={() => setOpen(s.schemeId)} />
                  <View style={{ flexDirection: 'row', gap: 18 }}>
                    <LinkButton title={`Copy ${s.schemeName}`} disabled={clone.isPending} onPress={() => confirm('Copy this scheme?', 'The copy is in the same year, without classes.', 'Copy', () => clone.mutate(s.schemeId, { onSuccess: opened }))} />
                    <LinkButton title="Remove" onPress={() => confirm('Remove this scheme?', 'Its terms, exams and subject set-up go, and its classes are freed.', 'Remove', () => drop.mutate(s.schemeId))} />
                  </View>
                </View>
              ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
