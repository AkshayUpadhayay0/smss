import { useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import * as api from '../../../api/adminTransport';
import type { Driver, DriverAreaTimes, DriverItem } from '../../../api/adminTransport';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { useIsOpen } from '../../lock/queries';
import { ErrorLine, LinkButton, Muted, TimeField, useAdminAction } from '../daily/parts';
import { Pager } from '../money/parts';
import { amountOf } from '../money/rules';
import { PhotoEditor } from '../people/Photo';
import { Credentials, Heading, Toggle, useLookup, useSchoolAdminDashboard } from '../people/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, confirm, PageHeader, Panel, useCloseOnBack } from '../../../components/look/ui';
import { areaTimesProblem, expiryText, LICENCE, MOBILE, plate } from './rules';

const hhmm = (t: string | null) => t?.slice(0, 5) ?? null;

function DriverForm({ driver: d, today, done }: { driver: Driver | null; today: string; done: () => void }) {
  const open = useIsOpen();
  const lookups = useLookup(['driver-lookups'], api.driverLookups);
  const [text, setText] = useState({
    firstName: d?.firstName ?? '',
    middleName: d?.middleName ?? '',
    lastName: d?.lastName ?? '',
    mobileNumber: d?.mobileNumber ?? '',
    email: d?.email ?? '',
    address: d?.address ?? '',
    dlNumber: d?.dlNumber ?? '',
    monthlySalary: '',
  });
  const [dob, setDob] = useState(d?.dateOfBirth.slice(0, 10) ?? null);
  const [doj, setDoj] = useState(d?.dateOfJoining.slice(0, 10) ?? today);
  const [dl, setDl] = useState(d?.dlValidUpto.slice(0, 10) ?? null);
  const [from, setFrom] = useState<string | null>(null);
  const [vehicleId, setVehicleId] = useState(d?.vehicleId ?? 0);
  // an area that is no longer active is dropped by the save
  const [areas, setAreas] = useState<DriverAreaTimes[]>(() => (d?.areas ?? []).filter((a) => a.isActive).map((a) => ({ areaId: a.areaId, morningPickupTime: hhmm(a.morningPickupTime), afternoonDropTime: hhmm(a.afternoonDropTime) })));
  const dropped = (d?.areas ?? []).filter((a) => !a.isActive).map((a) => a.areaName);
  const field = (key: keyof typeof text) => ({ value: text[key], onChangeText: (v: string) => setText((t) => ({ ...t, [key]: v })) });
  const setTimes = (areaId: number, patch: Partial<DriverAreaTimes>) => setAreas((all) => all.map((a) => (a.areaId === areaId ? { ...a, ...patch } : a)));
  const salary = !d && open('FINANCE') && text.monthlySalary.trim() ? amountOf(text.monthlySalary) : undefined;

  const save = useAdminAction(() =>
    api.saveDriver(d?.driverId ?? null, {
      firstName: text.firstName.trim(),
      middleName: text.middleName.trim() || null,
      lastName: text.lastName.trim(),
      dateOfBirth: dob!,
      dateOfJoining: doj,
      mobileNumber: text.mobileNumber.trim(),
      email: text.email.trim() || null,
      address: text.address.trim(),
      dlNumber: plate(text.dlNumber),
      dlValidUpto: dl!,
      vehicleId: vehicleId || null,
      areas,
      ...(salary ? { monthlySalary: salary, ...(from ? { salaryEffectiveFrom: from } : {}) } : {}),
    }),
  );

  const problem =
    !text.firstName.trim() || !text.lastName.trim()
      ? 'Enter the first and last name.'
      : !dob
        ? 'Choose the date of birth.'
        : !MOBILE.test(text.mobileNumber.trim())
          ? 'Enter a 10-digit mobile number.'
          : !LICENCE.test(plate(text.dlNumber))
            ? 'Licence number: 5 to 30 letters, digits, / or -.'
            : !dl
              ? 'Choose the licence validity date.'
              : !text.address.trim()
                ? 'Enter the address.'
                : salary === null
                  ? 'The salary must be an amount above zero.'
                  : areaTimesProblem(areas);

  return (
    <>
      <Panel style={{ gap: 12 }}>
        <Muted>A driver is also an employee, listed under All employees and in Payroll.</Muted>
        <Input label="First name" maxLength={100} {...field('firstName')} />
        <Input label="Middle name (optional)" maxLength={100} {...field('middleName')} />
        <Input label="Last name" maxLength={100} {...field('lastName')} />
        <DateField label="Date of birth" value={dob} initial={today} max={today} onChange={setDob} />
        <DateField label="Date of joining" value={doj} initial={today} onChange={setDoj} />
        <Input label="Mobile number" keyboardType="phone-pad" maxLength={10} {...field('mobileNumber')} />
        <Input label="Email (optional)" keyboardType="email-address" autoCapitalize="none" maxLength={150} {...field('email')} />
        <Input label="Address" multiline maxLength={500} {...field('address')} />
        <Input label="Driving licence number" autoCapitalize="characters" maxLength={35} {...field('dlNumber')} />
        <DateField label="Licence valid upto" value={dl} initial={today} onChange={setDl} />
        <Select label="Vehicle" value={vehicleId} onChange={setVehicleId} options={[{ value: 0, label: 'Not assigned' }, ...(lookups.data?.vehicles ?? []).map((v) => ({ value: v.id, label: v.name }))]} />
      </Panel>
      <Heading>Areas covered</Heading>
      {dropped.length ? <Muted>Inactive areas are removed on save: {dropped.join(', ')}.</Muted> : null}
      <Muted>The times are when the bus reaches the area, not a per-student time.</Muted>
      {(lookups.data?.areas ?? []).map((a) => {
        const chosen = areas.find((x) => x.areaId === a.id);
        return (
          <Panel key={a.id} style={{ gap: 8 }}>
            <Toggle label={a.name} value={!!chosen} onChange={(on) => setAreas((all) => (on ? [...all, { areaId: a.id, morningPickupTime: null, afternoonDropTime: null }] : all.filter((x) => x.areaId !== a.id)))} />
            {chosen ? (
              <>
                <TimeField label="Approximate pickup" value={chosen.morningPickupTime ?? ''} onChange={(v) => setTimes(a.id, { morningPickupTime: v || null })} />
                <TimeField label="Approximate drop" value={chosen.afternoonDropTime ?? ''} onChange={(v) => setTimes(a.id, { afternoonDropTime: v || null })} />
                {chosen.morningPickupTime || chosen.afternoonDropTime ? <LinkButton title="Clear times" onPress={() => setTimes(a.id, { morningPickupTime: null, afternoonDropTime: null })} /> : null}
              </>
            ) : null}
          </Panel>
        );
      })}
      {!d && open('FINANCE') ? (
        <Panel style={{ gap: 12 }}>
          <Input label="Monthly salary (₹, optional)" keyboardType="decimal-pad" {...field('monthlySalary')} />
          <DateField label="Salary from (date of joining if not chosen)" value={from} initial={doj} onChange={setFrom} />
        </Panel>
      ) : null}
      <ErrorLine error={save.error ?? lookups.error} />
      {problem ? <Muted>{problem}</Muted> : null}
      <Button title={d ? 'Update' : 'Create'} disabled={!!problem} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: done })} />
      <Button title="Cancel" variant="ghost" onPress={done} />
    </>
  );
}

/** One driver: photo, login, edit and status. The one-time password is held here, so this stays mounted while it shows. */
function DriverPage({ id, edit, done }: { id: string; edit: (d: Driver) => void; done: () => void }) {
  const router = useRouter();
  const open = useIsOpen();
  const detail = useLookup(['driver', id], () => api.getDriver(id));
  const toggle = useAdminAction(() => api.toggleDriver(id));
  const login = useAdminAction(() => api.createDriverLogin(id));
  const d = detail.data;
  if (login.data) {
    return (
      <Credentials
        loginId={login.data.orgUserId}
        password={login.data.temporaryPassword}
        note={login.data.emailSent ? `Also emailed to ${login.data.emailSentTo}.` : 'No email was sent. Give these to the driver yourself.'}
        onDone={() => login.reset()}
      />
    );
  }
  return (
    <QueryState loading={detail.isPending} error={d ? null : detail.error} onRetry={() => void detail.refetch()}>
      {d ? (
        <>
          <Panel style={{ gap: 4 }}>
            <Text variant="heading" weight="bold" color={palette.ink}>
              {d.fullName}
            </Text>
            <Muted>
              {d.driverId} · {d.mobileNumber} · {d.statusName}
            </Muted>
            <Muted>Licence {d.dlNumber}</Muted>
            <Muted>{d.areas.map((a) => a.areaName).join(', ') || 'No areas'}</Muted>
            {d.hasLogin ? <Muted>Login: {d.loginId}</Muted> : null}
          </Panel>
          <Button title="Edit driver" variant="secondary" onPress={() => edit(d)} />
          {!d.hasLogin && d.statusName === 'Active' ? (
            <Button title="Create login" icon="key" loading={login.isPending} onPress={() => confirm('Create a login?', `${d.fullName} gets the Driver role. The password is shown once.`, 'Create', () => login.mutate(undefined))} />
          ) : null}
          {open('EMPLOYEES') ? <LinkButton title="Open employee record" onPress={() => router.push(`/(admin)/employee/${encodeURIComponent(id)}` as Href)} /> : null}
          <ErrorLine error={login.error ?? toggle.error} />
          <Heading>Photo</Heading>
          <PhotoEditor hasPhoto={!!d.photoUrl} upload={(f) => api.uploadDriverPhoto(id, f)} remove={() => api.removeDriverPhoto(id)} />
          <Button
            title={d.statusName === 'Active' ? 'Deactivate driver' : 'Activate driver'}
            variant={d.statusName === 'Active' ? 'danger' : 'secondary'}
            loading={toggle.isPending}
            onPress={() => confirm(`${d.statusName === 'Active' ? 'Deactivate' : 'Activate'} this driver?`, d.fullName, 'Yes', () => toggle.mutate(undefined))}
          />
          <Button title="Back to drivers" variant="ghost" onPress={done} />
        </>
      ) : null}
    </QueryState>
  );
}

type Open_ = { kind: 'page'; id: string } | { kind: 'form'; driver: Driver | null } | null;

export function AdminDrivers() {
  const today = useSchoolAdminDashboard().data?.today;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [view, setView] = useState<Open_>(null);
  const close = useCallback(() => setView(null), []);
  useCloseOnBack(view !== null, close);
  const list = useLookup(['drivers', search.trim(), page], () => api.listDrivers({ search: search.trim(), page, pageSize: 20 }));
  const line = (d: DriverItem) => [d.mobileNumber, d.vehicleLabel ?? 'No vehicle', d.statusName, d.isWorking ? null : 'Not working'].filter(Boolean).join(' · ');
  return (
    <AppScreen header={<PageHeader back title="Drivers" subtitle={list.data ? `${list.data.total} driver(s)` : null} />} onRefresh={view ? undefined : () => void list.refetch()}>
      {view?.kind === 'form' && today ? (
        <DriverForm driver={view.driver} today={today} done={close} />
      ) : view?.kind === 'page' ? (
        <DriverPage id={view.id} done={close} edit={(driver) => setView({ kind: 'form', driver })} />
      ) : (
        <>
          <Button title="Add driver" icon="plus" disabled={!today} onPress={() => setView({ kind: 'form', driver: null })} />
          <Input
            label="Search by name, ID, mobile or licence"
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
          />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.items.length === 0 ? { title: 'No drivers', icon: 'user' } : null}>
            {(list.data?.items ?? []).map((d) => (
              <Panel key={d.driverId} style={{ gap: 4 }}>
                <Text variant="body" weight="bold" color={palette.ink}>
                  {d.fullName}
                </Text>
                <Muted>{line(d)}</Muted>
                <Text variant="small" color={d.dlStatus === 'EXPIRED' ? palette.red : palette.muted}>
                  Licence: {expiryText(d.dlStatus, d.dlDaysLeft)}
                </Text>
                <View style={{ flexDirection: 'row' }}>
                  <LinkButton title="Open" onPress={() => setView({ kind: 'page', id: d.driverId })} />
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
