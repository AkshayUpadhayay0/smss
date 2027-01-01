import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminTransport';
import type { Vehicle } from '../../../api/adminTransport';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { Pager } from '../money/parts';
import { useLookup, useSchoolAdminDashboard } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { expiryText, plate, PLATE } from './rules';

const whole = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : null);

function VehicleForm({ vehicle: v, done }: { vehicle: Vehicle | null; done: () => void }) {
  const today = useSchoolAdminDashboard().data?.today;
  const lookups = useLookup(['vehicle-lookups'], api.vehicleLookups);
  const [label, setLabel] = useState(v?.vehicleLabel ?? '');
  const [reg, setReg] = useState(v?.registrationNumber ?? '');
  const [type, setType] = useState<number | null>(v?.vehicleTypeId ?? null);
  const [ownership, setOwnership] = useState<number | null>(v?.ownershipId ?? null);
  const [year, setYear] = useState(v?.modelYear?.toString() ?? '');
  const [seats, setSeats] = useState(v?.seatingCapacity?.toString() ?? '');
  const [owner, setOwner] = useState(v?.ownerName ?? '');
  const [contact, setContact] = useState(v?.ownerContact ?? '');
  const [service, setService] = useState(v?.lastServiceDate?.slice(0, 10) ?? null);
  const [puc, setPuc] = useState(v?.pucExpiryDate?.slice(0, 10) ?? null);
  const [insurance, setInsurance] = useState(v?.insuranceExpiryDate?.slice(0, 10) ?? null);
  const rented = !!lookups.data?.ownerships.find((o) => o.id === ownership)?.isRented;
  const save = useAdminAction(() =>
    api.saveVehicle(v?.vehicleId ?? null, {
      vehicleLabel: label.trim(),
      registrationNumber: plate(reg),
      vehicleTypeId: type!,
      ownershipId: ownership!,
      modelYear: whole(year),
      seatingCapacity: whole(seats),
      // the server refuses owner details on a vehicle that is not rented
      ownerName: rented ? owner.trim() || null : null,
      ownerContact: rented ? contact.trim() || null : null,
      lastServiceDate: service,
      pucExpiryDate: puc,
      insuranceExpiryDate: insurance,
    }),
  );
  const problem = !label.trim() ? 'Enter the vehicle number or label.' : !PLATE.test(plate(reg)) ? 'Registration: 4 to 20 letters, digits or hyphens.' : type === null || ownership === null ? 'Choose the type and ownership.' : null;

  return (
    <Panel style={{ gap: 12 }}>
      <Input label="Vehicle number / label" maxLength={50} value={label} onChangeText={setLabel} />
      <Input label="Registration number" autoCapitalize="characters" maxLength={25} value={reg} onChangeText={setReg} />
      <Select label="Vehicle type" value={type} onChange={setType} options={(lookups.data?.vehicleTypes ?? []).map((t) => ({ value: t.id, label: t.name }))} />
      <Select label="Ownership" value={ownership} onChange={setOwnership} options={(lookups.data?.ownerships ?? []).map((t) => ({ value: t.id, label: t.name }))} />
      <Input label="Model year (optional)" keyboardType="number-pad" maxLength={4} value={year} onChangeText={setYear} />
      <Input label="Seating capacity (optional)" keyboardType="number-pad" maxLength={3} value={seats} onChangeText={setSeats} />
      {rented ? (
        <>
          <Input label="Owner / vendor name" maxLength={100} value={owner} onChangeText={setOwner} />
          <Input label="Owner / vendor contact" maxLength={20} value={contact} onChangeText={setContact} />
        </>
      ) : null}
      {today ? (
        <>
          <DateField label="Last service date" value={service} initial={today} max={today} onChange={setService} />
          <DateField label="PUC expiry date" value={puc} initial={today} onChange={setPuc} />
          <DateField label="Insurance expiry date" value={insurance} initial={today} onChange={setInsurance} />
        </>
      ) : null}
      <ErrorLine error={save.error ?? lookups.error} />
      {problem ? <Muted>{problem}</Muted> : null}
      <Button title={v ? 'Update' : 'Create'} disabled={!!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </Panel>
  );
}

export function AdminVehicles() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<Vehicle | 'new' | null>(null);
  const close = useCallback(() => setForm(null), []);
  useCloseOnBack(form !== null, close);
  const list = useLookup(['vehicles', search.trim(), page], () => api.listVehicles({ search: search.trim(), page, pageSize: 20 }));
  const toggle = useAdminAction(api.toggleVehicle);
  return (
    <AppScreen header={<PageHeader back title="Vehicles" subtitle={list.data ? `${list.data.total} vehicle(s)` : null} />} onRefresh={form ? undefined : () => void list.refetch()}>
      {form ? (
        <VehicleForm vehicle={form === 'new' ? null : form} done={close} />
      ) : (
        <>
          <Button title="Add vehicle" icon="plus" onPress={() => setForm('new')} />
          <Input
            label="Search by label or registration"
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
          />
          <ErrorLine error={toggle.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.items.length === 0 ? { title: 'No vehicles', icon: 'truck' } : null}>
            {(list.data?.items ?? []).map((v) => (
              <Panel key={v.vehicleId} style={{ gap: 4 }}>
                <Text variant="body" weight="bold" color={palette.ink}>
                  {v.vehicleLabel} · {v.registrationNumber}
                </Text>
                <Muted>{[v.vehicleTypeName, v.ownershipName, v.seatingCapacity ? `${v.seatingCapacity} seats` : null, `${v.activeDriverCount} driver(s)`, v.statusName].filter(Boolean).join(' · ')}</Muted>
                <Text variant="small" color={v.pucStatus === 'EXPIRED' || v.insuranceStatus === 'EXPIRED' ? palette.red : palette.muted}>
                  PUC: {expiryText(v.pucStatus, v.pucDaysLeft)} · Insurance: {expiryText(v.insuranceStatus, v.insuranceDaysLeft)}
                </Text>
                <View style={{ flexDirection: 'row', gap: 20 }}>
                  <LinkButton title="Edit" onPress={() => setForm(v)} />
                  <LinkButton
                    title={v.statusName === 'Active' ? 'Deactivate' : 'Activate'}
                    disabled={toggle.isPending}
                    onPress={() => confirm(`${v.statusName === 'Active' ? 'Deactivate' : 'Activate'} this vehicle?`, v.vehicleLabel, 'Yes', () => toggle.mutate(v.vehicleId))}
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
