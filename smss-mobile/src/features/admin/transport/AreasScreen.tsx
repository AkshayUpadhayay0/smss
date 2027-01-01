import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminTransport';
import type { Area, FeeChange } from '../../../api/adminTransport';
import { Button } from '../../../components/Button';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Text } from '../../../components/Text';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { inr } from '../derive';
import { Pager } from '../money/parts';
import { Toggle, useLookup } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';

const FEE_STATUS = { WILL_CHANGE: 'Will change', OVERRIDE_KEPT: 'Keeps its override', NOT_BILLED_YET: 'Not billed yet', NO_CHANGE: 'No change' };

/** A new fee is previewed first: by default only new assignments get it. */
function FeeChangeForm({ area, newFee, done }: { area: Area; newFee: number; done: () => void }) {
  const [existing, setExisting] = useState(false);
  const change: FeeChange = { newFee, expectedCurrentFee: area.transportFee, applyToExisting: existing };
  const preview = useLookup(['fee-change', area.areaId, newFee, String(existing)], () => api.previewFeeChange(area.areaId, change));
  const apply = useAdminAction(() => api.applyFeeChange(area.areaId, change));
  const p = preview.data;
  return (
    <>
      <Panel style={{ gap: 8 }}>
        <Text variant="body" weight="bold">
          {area.areaName}: {inr(area.transportFee)} → {inr(newFee)}
        </Text>
        <Toggle label="Also apply to students already assigned (unpaid, not-yet-due installments only)" value={existing} onChange={setExisting} />
      </Panel>
      <QueryState loading={preview.isPending} error={preview.error} onRetry={() => void preview.refetch()}>
        {p ? <Muted>{existing ? `${p.studentsAffected} student(s), ${p.duesAffected} installment(s) change.` : 'Only new assignments get the new fee.'}</Muted> : null}
        {existing
          ? (p?.students ?? []).map((s) => (
              <Panel key={`${s.studentId}-${s.academicYearName}`} style={{ gap: 2 }}>
                <Text variant="label">{s.studentName}</Text>
                <Muted>
                  {s.academicYearName} · {FEE_STATUS[s.status]} · {s.duesCreated} re-priced, {s.duesKept} kept
                </Muted>
              </Panel>
            ))
          : null}
      </QueryState>
      <ErrorLine error={apply.error} />
      <Button title="Apply fee" disabled={!p || preview.isFetching} loading={apply.isPending} onPress={() => confirm('Apply this fee?', `${area.areaName}: ${inr(newFee)}`, 'Apply', () => apply.mutate(undefined, { onSuccess: done }))} />
      <Button title="Keep the old fee" variant="ghost" onPress={done} />
    </>
  );
}

function AreaForm({ area, done, feeChange }: { area: Area | null; done: () => void; feeChange: (a: Area, fee: number) => void }) {
  const [name, setName] = useState(area?.areaName ?? '');
  const [distance, setDistance] = useState(area?.distanceKm?.toString() ?? '');
  const [fee, setFee] = useState(area ? String(area.transportFee) : '');
  const [remarks, setRemarks] = useState(area?.remarks ?? '');
  const amount = /^\d+(\.\d{1,2})?$/.test(fee.trim()) ? Number(fee) : null;
  const km = distance.trim() === '' ? null : Number(distance);
  const newFee = !!area && amount !== null && amount !== area.transportFee;
  // an edited fee is saved through the previewed fee change, so the other fields keep the old fee here
  const save = useAdminAction(() => api.saveArea(area?.areaId ?? null, { areaName: name.trim(), distanceKm: km, transportFee: newFee ? area!.transportFee : amount!, remarks: remarks.trim() || null }));
  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Area name" maxLength={100} value={name} onChangeText={setName} />
      <Input label="Distance (km, optional)" keyboardType="decimal-pad" value={distance} onChangeText={setDistance} />
      <Input label="Transport fee (₹)" keyboardType="decimal-pad" value={fee} onChangeText={setFee} hint={newFee ? 'You will see what changes before the new fee is applied.' : undefined} />
      <Input label="Remarks (optional)" multiline maxLength={500} value={remarks} onChangeText={setRemarks} />
      <ErrorLine error={save.error} />
      <Button
        title={area ? 'Update' : 'Create'}
        disabled={!name.trim() || amount === null || (km !== null && !(km >= 0))}
        loading={save.isPending}
        onPress={() => save.mutate(undefined, { onSuccess: () => (newFee ? feeChange(area!, amount!) : done()) })}
      />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

function BillExisting({ done }: { done: () => void }) {
  const preview = useLookup(['bill-existing'], api.previewBillExisting);
  const apply = useAdminAction(api.applyBillExisting);
  const p = preview.data;
  return (
    <>
      {apply.data ? (
        <Text variant="label" color={palette.green}>
          {apply.data.studentsBilled} student(s) billed, {apply.data.duesCreated} installment(s) created.
        </Text>
      ) : (
        <QueryState loading={preview.isPending} error={preview.error} onRetry={() => void preview.refetch()}>
          {p ? (
            <>
              <Muted>
                {p.studentsToBill
                  ? `${p.studentsToBill} student(s) get a Transport fee: ${p.duesToCreate} installments, ${inr(p.amountToCreate)}. Billed ${p.frequency.toLowerCase()}, due day ${p.dueDay}.`
                  : 'Nothing to bill: every assigned student already has a Transport fee, or cannot be billed.'}
              </Muted>
              {p.students.map((s) => (
                <Panel key={`${s.studentId}-${s.academicYearName}`} style={{ gap: 2 }}>
                  <Text variant="label">{s.studentName}</Text>
                  <Muted>
                    {s.areaName} · {s.skipReason ?? `${s.duesToCreate} installment(s)`}
                  </Muted>
                </Panel>
              ))}
              <ErrorLine error={apply.error} />
              {p.studentsToBill ? <Button title="Create fees" loading={apply.isPending} onPress={() => confirm('Create these fees?', `${inr(p.amountToCreate)} in total.`, 'Create', () => apply.mutate(undefined))} /> : null}
            </>
          ) : null}
        </QueryState>
      )}
      <Button title="Done" variant="ghost" onPress={done} />
    </>
  );
}

type View_ = { kind: 'edit'; area: Area | null } | { kind: 'fee'; area: Area; fee: number } | { kind: 'bill' } | null;

export function AdminAreas() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [view, setView] = useState<View_>(null);
  const close = useCallback(() => setView(null), []);
  useCloseOnBack(view !== null, close);
  const list = useLookup(['areas', search.trim(), page], () => api.listAreas({ search: search.trim(), page, pageSize: 20 }));
  const setting = useLookup(['billing-setting'], api.getBillingSetting);
  const toggle = useAdminAction(api.toggleArea);
  return (
    <AppScreen header={<PageHeader back title="Transport Areas" subtitle={setting.data ? `Billed ${setting.data.frequency.toLowerCase()}, due day ${setting.data.dueDay}` : null} />} onRefresh={view ? undefined : () => void list.refetch()}>
      {view?.kind === 'edit' ? (
        <AreaForm area={view.area} done={close} feeChange={(area, fee) => setView({ kind: 'fee', area, fee })} />
      ) : view?.kind === 'fee' ? (
        <FeeChangeForm area={view.area} newFee={view.fee} done={close} />
      ) : view?.kind === 'bill' ? (
        <BillExisting done={close} />
      ) : (
        <>
          <Button title="Add area" icon="plus" onPress={() => setView({ kind: 'edit', area: null })} />
          <Button title="Bill existing assignments" variant="secondary" onPress={() => setView({ kind: 'bill' })} />
          <Input
            label="Search"
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
          />
          <ErrorLine error={toggle.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.items.length === 0 ? { title: 'No areas', icon: 'map' } : null}>
            {(list.data?.items ?? []).map((a) => (
              <Panel key={a.areaId} style={{ gap: 4 }}>
                <Text variant="body" weight="bold" color={palette.ink}>
                  {a.areaName}
                </Text>
                <Muted>{[inr(a.transportFee), a.distanceKm === null ? null : `${a.distanceKm} km`, `${a.activeDriverCount} driver(s)`, a.statusName].filter(Boolean).join(' · ')}</Muted>
                <View style={{ flexDirection: 'row', gap: 20 }}>
                  <LinkButton title="Edit" onPress={() => setView({ kind: 'edit', area: a })} />
                  <LinkButton
                    title={a.statusName === 'Active' ? 'Deactivate' : 'Activate'}
                    disabled={toggle.isPending}
                    onPress={() => confirm(`${a.statusName === 'Active' ? 'Deactivate' : 'Activate'} this area?`, a.areaName, 'Yes', () => toggle.mutate(a.areaId))}
                  />
                </View>
              </Panel>
            ))}
            {list.data ? <Pager page={page} size={20} total={list.data.total} onPage={setPage} /> : null}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
