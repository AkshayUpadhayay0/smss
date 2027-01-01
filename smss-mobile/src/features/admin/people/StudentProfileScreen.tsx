import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { useIsOpen } from '../../lock/queries';
import { StudentTransportSection } from '../transport/StudentTransportSection';
import * as people from '../../../api/adminPeople';
import { Button } from '../../../components/Button';
import { QueryState } from '../../../components/QueryState';
import { Text } from '../../../components/Text';
import { formatFull } from '../../../lib/dates';
import { ErrorLine, Muted, useAdminAction } from '../daily/parts';
import { palette } from '../../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { StudentDocumentsSection } from './Documents';
import { Facts, Heading, ListItem, OpenFile, ResetPassword, useLookup, useSchoolId } from './parts';
import { PhotoEditor } from './Photo';

export function AdminStudentProfile({ studentId }: { studentId: string }) {
  const schoolId = useSchoolId();
  const router = useRouter();
  const open = useIsOpen();
  const profile = useLookup(['student', studentId], () => people.getStudent(schoolId, studentId));
  const [resetting, setResetting] = useState(false);
  const create = useAdminAction(() => people.createStudentLogin(schoolId, studentId));
  const resend = useAdminAction(() => people.resendStudentLink(schoolId, studentId));
  const s = profile.data;
  const login = resend.data ?? create.data;

  return (
    <AppScreen header={<PageHeader back title={s?.fullName ?? 'Student'} subtitle={s ? [s.className, s.sectionName].filter(Boolean).join(' · ') : null} />} onRefresh={() => void profile.refetch()}>
      <QueryState loading={profile.isPending} error={s ? null : profile.error} onRetry={() => void profile.refetch()}>
        {s ? (
          <>
            <Facts
              items={[
                ['Student id', s.studentId],
                ['Admission number', s.admissionNumber],
                ['Status', s.statusName],
                ['Roll number', s.rollNumber],
                ['Academic year', s.academicYearName],
                ['Date of birth', formatFull(s.dateOfBirth.slice(0, 10))],
                ['Admission date', formatFull(s.admissionDate.slice(0, 10))],
                ['Gender', s.genderName],
                ['Blood group', s.bloodGroupName],
                ['Category', s.studentCategoryName],
                ['Admission type', s.admissionTypeName],
                ['Aadhaar', s.aadharNumberMasked],
                ['Mobile', s.mobileNumber],
                ['Email', s.email],
              ]}
            />
            {open('FEES') ? <Button title="Fees" icon="credit-card" onPress={() => router.push(`/(admin)/student-fees/${encodeURIComponent(studentId)}?name=${encodeURIComponent(s.fullName)}` as Href)} /> : null}
            <StudentTransportSection studentId={studentId} />
            <Heading>Parents and guardians</Heading>
            {s.guardians.length === 0 ? <Muted>None on record.</Muted> : null}
            {s.guardians.map((g) => (
              <ListItem key={g.guardianId} title={g.fullName} lines={[`${g.relationship}${g.isPrimary ? ' · Primary' : ''}`, g.mobileNumber, g.email]} />
            ))}
            {s.siblings?.length ? (
              <>
                <Heading>Brothers and sisters</Heading>
                {s.siblings.map((b) => (
                  <ListItem key={b.studentId} title={b.studentName} lines={[[b.className, b.sectionName].filter(Boolean).join(' · ')]} />
                ))}
              </>
            ) : null}

            <Heading>Login</Heading>
            {resetting && s.loginId ? (
              <ResetPassword loginId={s.loginId} name={s.fullName} done={() => setResetting(false)} />
            ) : (
              <Panel style={{ gap: 10 }}>
                <Text variant="body" color={palette.ink} selectable>
                  {s.loginId ?? 'No login yet'}
                </Text>
                {login ? <Muted>{login.linkSent ? 'A link to set the password was sent to the parent.' : (login.message ?? 'The link could not be sent.')}</Muted> : null}
                <ErrorLine error={create.error ?? resend.error} />
                {s.loginId ? (
                  <>
                    <Button title="Send set-password link again" variant="secondary" loading={resend.isPending} onPress={() => resend.mutate(undefined)} />
                    <Button title="Reset password" variant="secondary" onPress={() => setResetting(true)} />
                  </>
                ) : (
                  <Button title="Create login" loading={create.isPending} onPress={() => create.mutate(undefined)} />
                )}
              </Panel>
            )}

            <Heading>ID card and photo</Heading>
            <Panel>
              <OpenFile title="Open ID card (PDF)" path={`/api/StudentIdCard/student/${encodeURIComponent(studentId)}`} fileName={`id-card-${studentId}.pdf`} />
              {s.profilePhotoUrl ? <OpenFile title="Open photo" path={`/api/Student/${encodeURIComponent(studentId)}/photo`} fileName={`${studentId}.jpg`} /> : null}
            </Panel>
            <PhotoEditor hasPhoto={!!s.profilePhotoUrl} upload={(f) => people.uploadStudentPhoto(schoolId, studentId, f)} remove={() => people.removeStudentPhoto(schoolId, studentId)} />

            <StudentDocumentsSection studentId={studentId} />

            {s.enrollments?.length ? (
              <>
                <Heading>Year by year</Heading>
                {s.enrollments.map((e) => (
                  <ListItem key={e.enrollmentId} title={`${e.academicYearName} · ${e.className} ${e.sectionName}`} lines={[e.rollNumber ? `Roll ${e.rollNumber}` : null, e.statusName]} />
                ))}
              </>
            ) : null}
            <Muted>Section change and leaving are under the Students tab. Please use SMSS on the web for them.</Muted>
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
