import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import * as people from '../../../api/adminPeople';
import type { Employee, EmployeeLookups, LookupItem } from '../../../api/adminPeople';
import { Button } from '../../../components/Button';
import { DateField } from '../../../components/DateField';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { formatFull } from '../../../lib/dates';
import { isProtectedStaffRole } from '../../../auth/roles';
import { useIsAdmissionStaff } from '../../admission/access';
import { useIsOpen } from '../../lock/queries';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { AppScreen, confirm, PageHeader, Panel } from '../../../components/look/ui';
import { SalarySection } from '../money/SalarySection';
import { EmployeeDocumentsSection } from './Documents';
import { Credentials, Facts, Heading, ListItem, OpenFile, ResetPassword, Toggle, useLookup, useServerToday } from './parts';
import { PhotoEditor } from './Photo';
import { adultProblem, blankToNull, emailProblem, mobileProblem } from './rules';

const SIZE = 25;

export function AdminEmployees({ tab = false }: { tab?: boolean }) {
  const staff = useIsAdmissionStaff();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('Active');
  const [page, setPage] = useState(1);
  const list = useLookup(['employees', search.trim(), status, page], () => people.getEmployees({ search: search.trim(), status: status === 'All' ? '' : status, page, pageSize: SIZE }));
  const total = list.data?.total ?? 0;

  return (
    <AppScreen header={<PageHeader back={!tab} title="Employees" subtitle={list.data ? `${total} staff` : null} />} onRefresh={() => void list.refetch()}>
      <Button title="Add employee" icon="plus" onPress={() => router.push('/(admin)/employee-form' as Href)} />
      {staff ? <Button title="Staff login" icon="key" variant="secondary" onPress={() => router.push('/(admin)/staff-logins' as Href)} /> : null}
      <Input
        label="Search"
        placeholder="Name, id or mobile"
        value={search}
        onChangeText={(v) => {
          setSearch(v);
          setPage(1);
        }}
      />
      <Select
        label="Status"
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={['Active', 'Inactive', 'All'].map((v) => ({ value: v, label: v }))}
      />
      <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.items.length === 0 ? { title: 'No employees found', icon: 'users' } : null}>
        {(list.data?.items ?? []).map((e) => (
          <ListItem
            key={e.employeeId}
            title={e.fullName}
            lines={[`${e.employeeId} · ${e.designationName}`, e.departmentName, e.statusName === 'Active' ? e.employmentStatusName : e.statusName]}
            onPress={() => router.push(`/(admin)/employee/${encodeURIComponent(e.employeeId)}` as Href)}
          />
        ))}
        {total > SIZE ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <LinkButton title="‹ Previous" disabled={page === 1} onPress={() => setPage(page - 1)} />
            <Muted>
              Page {page} of {Math.ceil(total / SIZE)}
            </Muted>
            <LinkButton title="Next ›" disabled={page * SIZE >= total} onPress={() => setPage(page + 1)} />
          </View>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

/** Role choice only: the screen owns the call, so the one-time password survives the refresh that follows it. */
function CreateLogin({ name, roles, busy, error, onCreate }: { name: string; roles: EmployeeLookups['assignableRoles']; busy: boolean; error: unknown; onCreate: (roleIds: number[]) => void }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<number[]>([]);
  if (!open) return <Button title="Create login" onPress={() => setOpen(true)} />;
  return (
    <Panel style={{ gap: 8 }}>
      <Muted>Choose what {name} can do.</Muted>
      {roles.map((r) => (
        <Toggle key={r.roleId} label={r.roleName} value={picked.includes(r.roleId)} onChange={(on) => setPicked(on ? [...picked, r.roleId] : picked.filter((x) => x !== r.roleId))} />
      ))}
      <ErrorLine error={error} />
      <Button title="Create this login" disabled={picked.length === 0} loading={busy} onPress={() => onCreate(picked)} />
      <Button title="Cancel" variant="ghost" onPress={() => setOpen(false)} />
    </Panel>
  );
}

export function AdminEmployeeDetail({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const open = useIsOpen();
  const detail = useLookup(['employee', employeeId], () => people.getEmployee(employeeId));
  const lookups = useLookup(['employee-lookups'], people.getEmployeeLookups);
  const toggle = useAdminAction(() => people.toggleEmployee(employeeId));
  const create = useAdminAction((roleIds: number[]) => people.createEmployeeLogin(employeeId, roleIds));
  const [resetting, setResetting] = useState(false);
  const staff = useIsAdmissionStaff();
  const e = detail.data;
  const active = e?.statusName === 'Active';
  // Admission Staff may only read the record of a School Admin, Principal or Accountant
  const readOnly = staff && !!e?.loginRoles.some(isProtectedStaffRole);
  const roles = (lookups.data?.assignableRoles ?? []).filter((r) => !staff || !isProtectedStaffRole(r.roleName));

  return (
    <AppScreen header={<PageHeader back title={e?.fullName ?? 'Employee'} subtitle={e ? `${e.employeeId} · ${e.designationName}` : null} />} onRefresh={() => void detail.refetch()}>
      <QueryState loading={detail.isPending} error={e ? null : detail.error} onRetry={() => void detail.refetch()}>
        {e ? (
          <>
            <Facts
              items={[
                ['Status', e.statusName],
                ['Employment', e.employmentStatusName],
                ['Type', e.employeeType],
                ['Department', e.departmentName],
                ['Mobile', e.mobileNumber],
                ['Alternate mobile', e.alternateMobile],
                ['Email', e.email],
                ['Address', e.address],
                ['Gender', e.genderName],
                ['Date of birth', formatFull(e.dateOfBirth.slice(0, 10))],
                ['Date of joining', formatFull(e.dateOfJoining.slice(0, 10))],
                ['Date of leaving', e.dateOfLeaving ? formatFull(e.dateOfLeaving.slice(0, 10)) : null],
                ['Qualification', e.qualification],
              ]}
            />
            {readOnly ? (
              <Muted>Only a School Admin can change this record.</Muted>
            ) : (
              <>
            <Button title="Edit" icon="edit-2" variant="secondary" onPress={() => router.push(`/(admin)/employee-form?id=${encodeURIComponent(employeeId)}` as Href)} />
            <Button
              title={active ? 'Deactivate' : 'Activate'}
              variant="ghost"
              loading={toggle.isPending}
              onPress={() => confirm(`${active ? 'Deactivate' : 'Activate'} ${e.fullName}?`, active ? 'Their record becomes inactive.' : '', active ? 'Deactivate' : 'Activate', () => toggle.mutate(undefined))}
            />
            <ErrorLine error={toggle.error} />
            {e.isDriver ? <Muted>This employee is a driver. Vehicle and areas are managed under Transport on the web.</Muted> : null}

            <Heading>Login</Heading>
            {create.data ? (
              <Credentials
                loginId={create.data.orgUserId}
                password={create.data.temporaryPassword}
                note={create.data.emailSent ? `Also emailed to ${create.data.emailSentTo}.` : 'No email was sent, so share these directly.'}
                onDone={() => create.reset()}
              />
            ) : e.loginId ? (
              resetting ? (
                <ResetPassword loginId={e.loginId} name={e.fullName} done={() => setResetting(false)} />
              ) : (
                <>
                  <Facts
                    items={[
                      ['Login id', e.loginId],
                      ['Roles', e.loginRoles.join(', ')],
                    ]}
                  />
                  {staff ? null : <Button title="Reset password" variant="secondary" onPress={() => setResetting(true)} />}
                </>
              )
            ) : (
              <CreateLogin name={e.fullName} roles={roles} busy={create.isPending} error={create.error} onCreate={(ids) => create.mutate(ids)} />
            )}

            {open('FINANCE') && !staff ? <SalarySection employeeId={employeeId} /> : null}
            <Heading>Photo</Heading>
            {e.photoUrl ? (
              <Panel>
                <OpenFile title="Open photo" path={`/api/Employee/${encodeURIComponent(employeeId)}/photo`} fileName={`${employeeId}.jpg`} />
              </Panel>
            ) : null}
            <PhotoEditor hasPhoto={!!e.photoUrl} upload={(f) => people.uploadEmployeePhoto(employeeId, f)} remove={() => people.removeEmployeePhoto(employeeId)} />
            <EmployeeDocumentsSection employeeId={employeeId} />
              </>
            )}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

const options = (list: LookupItem[]) => list.map((i) => ({ value: i.id, label: i.name }));

function EmployeeFields({ lookups, existing, today }: { lookups: EmployeeLookups; existing: Employee | null; today: string }) {
  const staff = useIsAdmissionStaff();
  const router = useRouter();
  const open = useIsOpen();
  const e = existing;
  const [f, setF] = useState({
    firstName: e?.firstName ?? '',
    middleName: e?.middleName ?? '',
    lastName: e?.lastName ?? '',
    dateOfBirth: e?.dateOfBirth.slice(0, 10) ?? (null as string | null),
    genderId: e?.genderId ?? (null as number | null),
    bloodGroupId: e?.bloodGroupId ?? (null as number | null),
    employeeType: e?.employeeType ?? (null as string | null),
    designationId: e?.designationId ?? (null as number | null),
    departmentId: e?.departmentId ?? (null as number | null),
    employmentStatusId: e?.employmentStatusId ?? lookups.employmentStatuses.find((s) => s.name === 'Active')?.id ?? (null as number | null),
    dateOfJoining: e?.dateOfJoining.slice(0, 10) ?? (null as string | null),
    dateOfLeaving: e?.dateOfLeaving?.slice(0, 10) ?? (null as string | null),
    qualification: e?.qualification ?? '',
    email: e?.email ?? '',
    mobileNumber: e?.mobileNumber ?? '',
    alternateMobile: e?.alternateMobile ?? '',
    address: e?.address ?? '',
    salary: '',
  });
  const [problem, setProblem] = useState<string | null>(null);
  const set = (next: Partial<typeof f>) => setF((old) => ({ ...old, ...next }));
  // a new employee's salary is write-only, as on the web; changing it later is the salary card on their page
  const askSalary = !e && open('FINANCE') && !staff;

  const save = useAdminAction(() =>
    people.saveEmployee(e?.employeeId ?? null, {
      designationId: f.designationId!,
      departmentId: f.departmentId!,
      employmentStatusId: f.employmentStatusId,
      employeeType: f.employeeType!,
      firstName: f.firstName.trim(),
      middleName: blankToNull(f.middleName),
      lastName: f.lastName.trim(),
      genderId: f.genderId,
      bloodGroupId: f.bloodGroupId,
      dateOfBirth: f.dateOfBirth!,
      email: blankToNull(f.email),
      mobileNumber: f.mobileNumber.trim(),
      alternateMobile: blankToNull(f.alternateMobile),
      address: f.address.trim(),
      dateOfJoining: f.dateOfJoining!,
      dateOfLeaving: f.dateOfLeaving,
      qualification: blankToNull(f.qualification),
      ...(askSalary && f.salary.trim() ? { monthlySalary: Number(f.salary) } : {}),
    }),
  );

  function submit() {
    const wrong =
      ((!f.firstName.trim() || !f.lastName.trim()) && 'Enter the first and last name.') ||
      (!f.dateOfBirth && 'Choose the date of birth.') ||
      adultProblem(f.dateOfBirth!, today) ||
      ((!f.employeeType || !f.designationId || !f.departmentId || !f.employmentStatusId) && 'Choose the type, designation, department and employment status.') ||
      (!f.dateOfJoining && 'Choose the date of joining.') ||
      (f.dateOfLeaving && f.dateOfLeaving < f.dateOfJoining! && 'Date of leaving cannot be before the date of joining.') ||
      (!f.mobileNumber.trim() && 'Enter the mobile number.') ||
      mobileProblem(f.mobileNumber) ||
      mobileProblem(f.alternateMobile) ||
      emailProblem(f.email) ||
      (!f.address.trim() && 'Enter the address.') ||
      (askSalary && f.salary.trim() && !(Number(f.salary) > 0) && 'Enter a salary above zero, or leave it empty.') ||
      null;
    setProblem(wrong);
    if (wrong) return;
    save.mutate(undefined, { onSuccess: (saved) => (e ? router.back() : router.replace(`/(admin)/employee/${encodeURIComponent(saved.employeeId)}` as Href)) });
  }

  return (
    <>
      <Input label="First name" maxLength={100} value={f.firstName} onChangeText={(firstName) => set({ firstName })} />
      <Input label="Middle name (optional)" maxLength={100} value={f.middleName} onChangeText={(middleName) => set({ middleName })} />
      <Input label="Last name" maxLength={100} value={f.lastName} onChangeText={(lastName) => set({ lastName })} />
      <DateField label="Date of birth" value={f.dateOfBirth} initial={`${Number(today.slice(0, 4)) - 25}-01-01`} max={today} onChange={(dateOfBirth) => set({ dateOfBirth })} />
      <Select label="Gender (optional)" value={f.genderId} onChange={(genderId) => set({ genderId })} options={options(lookups.genders)} />
      <Select label="Blood group (optional)" value={f.bloodGroupId} onChange={(bloodGroupId) => set({ bloodGroupId })} options={options(lookups.bloodGroups)} />
      <Select label="Type" value={f.employeeType} disabled={e?.isDriver} onChange={(employeeType) => set({ employeeType })} options={['Teaching', 'Non-Teaching'].map((v) => ({ value: v, label: v }))} />
      <Select label="Designation" value={f.designationId} disabled={e?.isDriver} onChange={(designationId) => set({ designationId })} options={options(lookups.designations)} />
      <Select label="Department" value={f.departmentId} onChange={(departmentId) => set({ departmentId })} options={options(lookups.departments)} />
      <Select label="Employment status" value={f.employmentStatusId} onChange={(employmentStatusId) => set({ employmentStatusId })} options={options(lookups.employmentStatuses)} />
      <DateField label="Date of joining" value={f.dateOfJoining} initial={today} onChange={(dateOfJoining) => set({ dateOfJoining })} />
      {e ? <DateField label="Date of leaving (optional)" value={f.dateOfLeaving} initial={today} min={f.dateOfJoining ?? undefined} onChange={(dateOfLeaving) => set({ dateOfLeaving })} /> : null}
      <Input label="Mobile" keyboardType="phone-pad" maxLength={10} value={f.mobileNumber} onChangeText={(mobileNumber) => set({ mobileNumber })} />
      <Input label="Alternate mobile (optional)" keyboardType="phone-pad" maxLength={10} value={f.alternateMobile} onChangeText={(alternateMobile) => set({ alternateMobile })} />
      <Input label="Email (optional)" keyboardType="email-address" autoCapitalize="none" maxLength={150} value={f.email} onChangeText={(email) => set({ email })} />
      <Input label="Address" multiline maxLength={1000} value={f.address} onChangeText={(address) => set({ address })} />
      <Input label="Qualification (optional)" maxLength={1000} value={f.qualification} onChangeText={(qualification) => set({ qualification })} />
      {askSalary ? <Input label="Monthly salary (optional)" keyboardType="decimal-pad" value={f.salary} onChangeText={(salary) => set({ salary })} /> : null}
      <ErrorLine error={problem ?? save.error} />
      <Button title={e ? 'Save changes' : 'Add employee'} loading={save.isPending} onPress={submit} />
    </>
  );
}

export function AdminEmployeeForm({ employeeId }: { employeeId: string | null }) {
  const today = useServerToday();
  const lookups = useLookup(['employee-lookups'], people.getEmployeeLookups);
  const existing = useLookup(['employee', employeeId], () => people.getEmployee(employeeId!), employeeId !== null);
  const ready = !!today && !!lookups.data && (employeeId === null || !!existing.data);
  const error = lookups.error ?? existing.error;
  return (
    <AppScreen header={<PageHeader back title={employeeId === null ? 'Add Employee' : 'Edit Employee'} />}>
      <QueryState loading={!ready && !error} error={ready ? null : error} onRetry={() => void (lookups.error ? lookups.refetch() : existing.refetch())}>
        {ready ? <EmployeeFields lookups={lookups.data!} existing={existing.data ?? null} today={today!} /> : null}
      </QueryState>
    </AppScreen>
  );
}
