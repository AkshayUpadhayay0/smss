import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminSetup';
import { Select } from '../../../components/Select';
import { Muted } from '../daily/parts';
import { useLookup } from '../people/parts';
import { confirm, useCloseOnBack } from '../../../components/look/ui';

/** The academic year a screen works in: the current one until another is picked. */
export function useYearPick() {
  const years = useLookup(['setup-years'], api.getYears);
  const [picked, setPicked] = useState<number | null>(null);
  const year = years.data?.find((y) => y.academicYearId === picked) ?? years.data?.find((y) => y.isCurrent) ?? years.data?.[0];
  return { years, year, pick: setPicked };
}

export function YearSelect({ pick }: { pick: ReturnType<typeof useYearPick> }) {
  const { years, year } = pick;
  return (
    <View style={{ gap: 4 }}>
      <Select
        label="Academic year"
        value={year?.academicYearId ?? null}
        options={(years.data ?? []).map((y) => ({ value: y.academicYearId, label: `${y.yearName}${y.isCurrent ? ' (current)' : ''}${y.isClosed ? ' (closed)' : ''}` }))}
        onChange={pick.pick}
      />
      {years.data && !years.data.length ? <Muted>No academic year yet. Add one under Academic years first.</Muted> : null}
      {year?.isClosed ? <Muted>This year is closed, so it cannot be changed. Reopen it under Academic years.</Muted> : null}
    </View>
  );
}

/** Asks before unsaved changes are thrown away (the back button, the header arrow, or anything else that would drop them). */
export function useUnsaved(dirty: boolean, leave?: () => void) {
  const router = useRouter();
  const ask = useCallback(
    (go: () => void) => (dirty ? confirm('Discard unsaved changes?', 'What you changed has not been saved.', 'Discard', go) : go()),
    [dirty],
  );
  // `leave` is for an editor that is opened inside a screen: back closes the editor, not the screen
  const onBack = useCallback(() => ask(leave ?? (() => (router.canGoBack() ? router.back() : router.replace('/(admin)' as never)))), [ask, leave, router]);
  useCloseOnBack(dirty, onBack);
  return { ask, onBack };
}
