import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import * as people from '../../../api/adminPeople';
import { Input } from '../../../components/Input';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { useIsAdmissionStaff } from '../../admission/access';
import { ErrorLine, LinkButton, Muted, useAdminAction } from '../daily/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { ResetPassword, useLookup, useSchoolId } from './parts';
import { loginStateText } from './rules';

function Card({ title, lines, children }: { title: string; lines: (string | null | undefined)[]; children?: React.ReactNode }) {
  return (
    <Panel style={{ gap: 4 }}>
      <Text variant="body" weight="bold" color={palette.ink}>
        {title}
      </Text>
      {lines.filter(Boolean).map((l, i) => (
        <Muted key={i}>{l}</Muted>
      ))}
      {children ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 }}>{children}</View> : null}
    </Panel>
  );
}

type Target = { loginId: string; name: string } | null;

export function AdminStudentLogins() {
  const staff = useIsAdmissionStaff(); // a password reset is the School Admin's
  const schoolId = useSchoolId();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [classId, setClassId] = useState(0);
  const [target, setTarget] = useState<Target>(null);
  const [note, setNote] = useState<string | null>(null);
  const classes = useLookup(['classes'], () => people.getClasses());
  const list = useLookup(['student-logins', search.trim(), classId], () => people.getStudentLogins(search.trim(), classId || undefined));
  const send = useAdminAction(async (r: people.StudentLoginRow) => (r.hasLogin ? people.resendStudentLink(schoolId, r.studentId) : people.createStudentLogin(schoolId, r.studentId)));

  return (
    <AppScreen header={<PageHeader back title="Student Login" subtitle="Create or reset" />} onRefresh={() => void list.refetch()}>
      {target ? (
        <ResetPassword loginId={target.loginId} name={target.name} done={() => setTarget(null)} />
      ) : (
        <>
          <Input label="Search" placeholder="Name or student id" value={search} onChangeText={setSearch} />
          <Select label="Class" value={classId} onChange={setClassId} options={[{ value: 0, label: 'All classes' }, ...(classes.data ?? []).map((c) => ({ value: c.classId, label: c.className }))]} />
          {note ? <Muted>{note}</Muted> : null}
          <ErrorLine error={send.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No students found', icon: 'users' } : null}>
            {(list.data ?? []).map((r) => (
              <Card key={r.studentId} title={r.studentName} lines={[[r.className, r.sectionName].filter(Boolean).join(' · '), r.loginId, loginStateText(r)]}>
                <LinkButton
                  title={r.hasLogin ? 'Send link again' : 'Create login'}
                  disabled={send.isPending}
                  onPress={() => {
                    setNote(null);
                    send.mutate(r, { onSuccess: (x) => setNote(x.linkSent ? `Link sent to ${r.studentName}’s parent.` : (x.message ?? 'The link could not be sent.')) });
                  }}
                />
                {!staff && r.hasLogin && r.loginId ? <LinkButton title="Reset password" onPress={() => setTarget({ loginId: r.loginId!, name: r.studentName })} /> : null}
                <LinkButton title="Open profile" onPress={() => router.push(`/(admin)/student/${encodeURIComponent(r.studentId)}` as Href)} />
              </Card>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}

export function AdminGuardianLogins() {
  const staff = useIsAdmissionStaff(); // a password reset is the School Admin's
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<Target>(null);
  const [note, setNote] = useState<string | null>(null);
  const list = useLookup(['guardian-logins', search.trim()], () => people.getGuardianLogins(search.trim()));
  const send = useAdminAction((r: people.GuardianLoginRow) => people.resendParentLink(r.guardianId));

  return (
    <AppScreen header={<PageHeader back title="Guardian Login" subtitle="Create or reset" />} onRefresh={() => void list.refetch()}>
      {target ? (
        <ResetPassword loginId={target.loginId} name={target.name} done={() => setTarget(null)} />
      ) : (
        <>
          <Input label="Search" placeholder="Name or mobile" value={search} onChangeText={setSearch} />
          {note ? <Muted>{note}</Muted> : null}
          <ErrorLine error={send.error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No guardians found', icon: 'users' } : null}>
            {(list.data ?? []).map((r) => (
              <Card key={r.guardianId} title={r.guardianName} lines={[r.mobileNumber, r.children.join(', '), r.loginId, loginStateText(r)]}>
                <LinkButton
                  title={r.hasLogin ? 'Send link again' : 'Create and send link'}
                  disabled={send.isPending}
                  onPress={() => {
                    setNote(null);
                    send.mutate(r, {
                      onSuccess: (x) => {
                        const failed = x.outcome === 'FAILED' || x.outcome === 'NOT_CREATED' || (x.deliveries.length > 0 && x.deliveries.every((d) => d.status === 'FAILED'));
                        setNote(failed ? (x.reason ?? 'The link could not be delivered: check the WhatsApp number or email.') : `Link sent to ${r.guardianName}.`);
                      },
                    });
                  }}
                />
                {!staff && r.hasLogin && r.loginId ? <LinkButton title="Reset password" onPress={() => setTarget({ loginId: r.loginId!, name: r.guardianName })} /> : null}
              </Card>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}

export function AdminStaffLogins() {
  const staff = useIsAdmissionStaff(); // a password reset is the School Admin's
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<Target>(null);
  const [shown, setShown] = useState<Record<string, string>>({});
  const list = useLookup(['staff-logins', search.trim()], () => people.getStaffLogins(search.trim()));
  // not useAdminAction: reading a password changes nothing, and it is not kept in the query cache
  const [error, setError] = useState<unknown>(null);
  async function toggle(loginId: string) {
    setError(null);
    if (shown[loginId]) return setShown(({ [loginId]: _drop, ...rest }) => rest);
    try {
      const { password } = await people.getStaffPassword(loginId);
      setShown((s) => ({ ...s, [loginId]: password }));
    } catch (e) {
      setError(e);
      void list.refetch();
    }
  }

  return (
    <AppScreen header={<PageHeader back title="Staff Login" subtitle="Create or reset" />} onRefresh={() => void list.refetch()}>
      {target ? (
        <ResetPassword loginId={target.loginId} name={target.name} done={() => setTarget(null)} />
      ) : (
        <>
          <Muted>A new login is created from the employee’s page.</Muted>
          <Input label="Search" placeholder="Name or employee id" value={search} onChangeText={setSearch} />
          <ErrorLine error={error} />
          <QueryState loading={list.isPending} error={list.error} onRetry={() => void list.refetch()} empty={list.data?.length === 0 ? { title: 'No staff logins', icon: 'key' } : null}>
            {(list.data ?? []).map((r) => (
              <Card key={r.loginId} title={r.displayName} lines={[r.loginId, r.roles.join(', '), r.isActive ? null : 'Inactive', shown[r.loginId] ? `Temporary password: ${shown[r.loginId]}` : null]}>
                {r.canViewPassword ? <LinkButton title={shown[r.loginId] ? 'Hide password' : 'Show password'} onPress={() => void toggle(r.loginId)} /> : null}
                {staff ? null : <LinkButton title="Reset password" onPress={() => setTarget({ loginId: r.loginId, name: r.displayName })} />}
              </Card>
            ))}
          </QueryState>
        </>
      )}
    </AppScreen>
  );
}
