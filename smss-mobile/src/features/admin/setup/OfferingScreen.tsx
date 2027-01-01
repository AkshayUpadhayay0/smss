import { useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { useSeed } from '../exams/parts';
import { Toggle } from '../people/parts';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { useUnsaved, useYearPick, YearSelect } from './parts';
import { badCapacity, offerClass, plural, toDrafts, toOfferingRequest, type ClassDraft } from './rules';

function Editor({ offering, saved, onDirty, onSaved }: { offering: api.YearOffering; saved: boolean; onDirty: (d: boolean) => void; onSaved: (o: api.YearOffering) => void }) {
  const [drafts, setDrafts] = useState(() => toDrafts(offering));
  const locked = offering.isClosed;
  const key = (d: ClassDraft[]) => JSON.stringify(toOfferingRequest(d));
  const dirty = key(drafts) !== key(toDrafts(offering));
  const change = (next: ClassDraft[]) => {
    setDrafts(next);
    onDirty(key(next) !== key(toDrafts(offering)));
  };
  const patch = (classId: number, f: (c: ClassDraft) => ClassDraft) => change(drafts.map((c) => (c.classId === classId ? f(c) : c)));
  const save = useAdminAction(() => api.saveOffering(offering.academicYearId, toOfferingRequest(drafts)));
  const bad = drafts.some((c) => c.offered && c.sections.some(badCapacity));
  const offered = drafts.filter((c) => c.offered);
  return (
    <>
      {drafts.length ? null : <Muted>There are no classes yet. Add them under Classes and sections, then come back.</Muted>}
      <Muted>
        {plural(offered.length, 'class', 'classes')}, {plural(offered.reduce((n, c) => n + c.sections.filter((s) => s.offered).length, 0), 'section')} offered
      </Muted>
      {locked ? null : (
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <LinkButton title="Offer all" onPress={() => change(drafts.map((c) => (c.isActive ? offerClass(c, true) : c)))} />
          <LinkButton
            title="Clear unused"
            onPress={() =>
              change(
                drafts.map((c) => {
                  const sections = c.sections.map((s) => (s.locked ? s : { ...s, offered: false }));
                  return { ...c, sections, offered: !!c.locked || sections.some((s) => s.offered) };
                }),
              )
            }
          />
        </View>
      )}
      {drafts.map((c) => (
        <Panel key={c.classId} style={{ gap: 6 }}>
          <Toggle label={`${c.className}${c.isActive ? '' : ' (inactive)'}`} value={c.offered} disabled={locked || (!c.offered && !c.isActive) || (c.offered && !!c.locked)} onChange={(on) => patch(c.classId, (x) => offerClass(x, on))} />
          {c.locked ? <Muted>Cannot be removed: {c.locked}.</Muted> : null}
          {c.sections.length ? null : <Muted>No sections yet.</Muted>}
          {c.sections.map((s) => (
            <View key={s.sectionId} style={{ paddingLeft: 12, gap: 6 }}>
              <Toggle
                label={`Section ${s.sectionName}${s.isActive ? '' : ' (inactive)'}`}
                value={s.offered}
                disabled={locked || (!s.offered && !s.isActive) || (s.offered && !!s.locked)}
                onChange={(on) => patch(c.classId, (x) => ({ ...x, offered: on || x.offered, sections: x.sections.map((y) => (y.sectionId === s.sectionId ? { ...y, offered: on } : y)) }))}
              />
              {s.offered ? (
                <Input
                  label={`Capacity of ${c.className} ${s.sectionName}`}
                  placeholder={s.masterCapacity != null ? `Default ${s.masterCapacity}` : 'No limit'}
                  keyboardType="number-pad"
                  editable={!locked}
                  value={s.capacity}
                  error={badCapacity(s) ? 'A whole number from 1 to 32767, or empty' : null}
                  onChangeText={(capacity) => patch(c.classId, (x) => ({ ...x, sections: x.sections.map((y) => (y.sectionId === s.sectionId ? { ...y, capacity } : y)) }))}
                />
              ) : null}
              {s.locked ? <Muted>In use: {s.locked}.</Muted> : null}
            </View>
          ))}
        </Panel>
      ))}
      <ErrorLine error={save.error} />
      {saved && !dirty ? <Muted>Saved.</Muted> : null}
      {locked ? null : (
        <Button
          title="Save this year’s classes"
          disabled={!dirty || bad}
          loading={save.isPending}
          onPress={() =>
            save.mutate(undefined, {
              onSuccess: (o) => {
                onDirty(false);
                onSaved(o);
              },
            })
          }
        />
      )}
    </>
  );
}

export function AdminOffering() {
  const pick = useYearPick();
  const yearId = pick.year?.academicYearId;
  const offering = useSeed(['setup-offering', yearId ?? 0], () => api.getOffering(yearId!), yearId !== undefined);
  const [dirty, setDirty] = useState(false);
  const [savedYear, setSavedYear] = useState<number | null>(null);
  const { ask, onBack } = useUnsaved(dirty);
  return (
    <AppScreen header={<PageHeader back onBack={onBack} title="This year’s classes" />}>
      <YearSelect
        pick={{
          ...pick,
          pick: (id) =>
            ask(() => {
              setDirty(false);
              pick.pick(id);
            }),
        }}
      />
      {yearId === undefined ? null : (
        <QueryState loading={offering.isPending} error={offering.error} onRetry={() => void offering.refetch()}>
          {offering.data ? (
            <Editor
              key={`${offering.data.academicYearId}-${offering.dataUpdatedAt}`}
              offering={offering.data}
              saved={savedYear === yearId}
              onDirty={setDirty}
              onSaved={(o) => {
                setSavedYear(o.academicYearId);
                offering.set(o);
              }}
            />
          ) : null}
        </QueryState>
      )}
    </AppScreen>
  );
}
