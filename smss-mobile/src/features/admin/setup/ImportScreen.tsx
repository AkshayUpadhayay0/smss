import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { QueryState } from '../../../components/QueryState';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Heading, Toggle, useLookup } from '../people/parts';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';
import { useYearPick, YearSelect } from './parts';
import { plural } from './rules';

const GROUPS: { key: api.ImportGroup; title: string; hint: string }[] = [
  { key: 'classes', title: 'Classes', hint: 'Each class you pick also gets Section A.' },
  { key: 'subjects', title: 'Subjects', hint: 'Subjects taught in the school.' },
  { key: 'designations', title: 'Designations', hint: 'Roles your staff hold.' },
  { key: 'departments', title: 'Departments', hint: 'Departments your staff belong to.' },
  { key: 'documentTypes', title: 'Document types', hint: 'Documents collected from students and staff.' },
];
const none = (): Record<api.ImportGroup, string[]> => ({ classes: [], subjects: [], designations: [], departments: [], documentTypes: [] });
const WHO = { STUDENT: 'students', EMPLOYEE: 'staff', BOTH: 'students and staff' };

export function AdminImportMasters() {
  const catalog = useLookup(['setup-import'], api.getImportCatalog);
  const pick = useYearPick();
  const [picked, setPicked] = useState(none);
  const [open, setOpen] = useState<api.ImportGroup | null>('classes');
  const total = GROUPS.reduce((n, g) => n + picked[g.key].length, 0);
  const tick = (group: api.ImportGroup, key: string, on: boolean) => setPicked((s) => ({ ...s, [group]: on ? [...s[group].filter((k) => k !== key), key] : s[group].filter((k) => k !== key) }));
  const blocked = picked.classes.length > 0 && (!pick.year || pick.year.isClosed);
  const run = useAdminAction(() => api.importMasters({ ...picked, academicYearId: picked.classes.length ? pick.year!.academicYearId : null }));
  const r = run.data;
  return (
    <AppScreen header={<PageHeader back title="Import masters" subtitle="Pick what your school uses" />}>
      {r ? (
        <Panel style={{ gap: 4 }}>
          <Heading>{r.totalCreated ? 'Import complete' : 'Nothing new to add'}</Heading>
          {[...GROUPS.map((g) => ({ label: g.title, ...r[g.key] })), { label: 'Sections', ...r.sections }]
            .filter((x) => x.created || x.skipped)
            .map((x) => (
              <Muted key={x.label}>
                {x.label}: {x.created} added{x.skipped ? `, ${x.skipped} already there` : ''}
              </Muted>
            ))}
          <LinkButton title="Dismiss" onPress={() => run.reset()} />
        </Panel>
      ) : null}
      <YearSelect pick={pick} />
      <Muted>Imported classes are offered in this year.</Muted>
      <QueryState loading={catalog.isPending} error={catalog.error} onRetry={() => void catalog.refetch()}>
        {GROUPS.map((g) => {
          const items = catalog.data?.[g.key] ?? [];
          const free = items.filter((i) => !i.alreadyAdded);
          return (
            <Panel key={g.key} style={{ gap: 4 }}>
              <LinkButton title={`${g.title}: ${picked[g.key].length} selected, ${free.length} available ${open === g.key ? '▲' : '▼'}`} onPress={() => setOpen(open === g.key ? null : g.key)} />
              {open === g.key ? (
                <>
                  <Muted>{g.hint}</Muted>
                  <View style={{ flexDirection: 'row', gap: 16 }}>
                    {free.length ? <LinkButton title="Select all" onPress={() => setPicked((s) => ({ ...s, [g.key]: free.map((i) => i.key) }))} /> : null}
                    {picked[g.key].length ? <LinkButton title="Clear" onPress={() => setPicked((s) => ({ ...s, [g.key]: [] }))} /> : null}
                  </View>
                  {items.map((i) =>
                    i.alreadyAdded ? (
                      <Muted key={i.key}>✓ {i.name} (already added)</Muted>
                    ) : (
                      <Toggle
                        key={i.key}
                        label={`${i.name}${i.appliesTo ? ` · ${WHO[i.appliesTo]}${i.isRequired ? ', required' : ''}` : ''}`}
                        value={picked[g.key].includes(i.key)}
                        onChange={(on) => tick(g.key, i.key, on)}
                      />
                    ),
                  )}
                </>
              ) : null}
            </Panel>
          );
        })}
      </QueryState>
      {blocked ? <ErrorLine error="Classes need an open academic year. Choose one, or untick the classes." /> : null}
      <ErrorLine error={run.error} />
      <Button
        title={total ? `Import ${plural(total, 'item')}` : 'Tick what you want'}
        disabled={!total || blocked}
        loading={run.isPending}
        onPress={() => confirm('Import masters?', `Add ${plural(total, 'selected item')}? Anything you already have stays as it is.`, 'Import', () => run.mutate(undefined, { onSuccess: () => setPicked(none()) }))}
      />
    </AppScreen>
  );
}
