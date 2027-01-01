import { useRouter, type Href } from 'expo-router';
import { getDirectoryStudent } from '../../api/admission';
import { palette } from '../../components/look/theme';
import { AppScreen, MenuRow, PageHeader } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { formatFull } from '../../lib/dates';
import { StudentDocumentsSection } from '../admin/people/Documents';
import { Facts, useLookup } from '../admin/people/parts';
import { useIsOpen } from '../lock/queries';

/** What Admission Staff see of a student: the directory fields (no phone, address or fees) and the documents. */
export function AdmissionStudentProfile({ studentId }: { studentId: string }) {
  const router = useRouter();
  const open = useIsOpen();
  const profile = useLookup(['directory-student', studentId], () => getDirectoryStudent(studentId));
  const s = profile.data;
  const actions = [
    { title: 'Change section', subtitle: 'Move to another section', icon: 'repeat', color: palette.blue, feature: 'SECTION_CHANGE', route: '/(admin)/section-change' },
    { title: 'Transfer certificate', subtitle: 'Issue a TC', icon: 'award', color: palette.violet, feature: 'TRANSFER_CERTIFICATES', route: '/(admin)/certificates' },
    { title: 'Student leaving', subtitle: 'Mark as left', icon: 'log-out', color: palette.red, feature: 'STUDENT_LEAVING', route: '/(admin)/student-leaving' },
  ] as const;

  return (
    <AppScreen header={<PageHeader back title={s?.fullName ?? 'Student'} subtitle={s ? [s.className, s.sectionName].filter(Boolean).join(' · ') : null} />} onRefresh={() => void profile.refetch()}>
      <QueryState loading={profile.isPending} error={s ? null : profile.error} onRetry={() => void profile.refetch()}>
        {s ? (
          <>
            <Facts
              items={[
                ['Admission number', s.admissionNumber],
                ['Student id', s.studentId],
                ['Status', s.statusName],
                ['Class', [s.className, s.sectionName].filter(Boolean).join(' · ')],
                ['Roll number', s.rollNumber],
                ['Academic year', s.academicYearName],
                ['Date of birth', formatFull(s.dateOfBirth.slice(0, 10))],
                ['Admission date', formatFull(s.admissionDate.slice(0, 10))],
                ['Guardian', s.primaryGuardianName],
              ]}
            />
            <StudentDocumentsSection studentId={studentId} />
            {actions
              .filter((a) => open(a.feature))
              .map((a) => (
                <MenuRow key={a.title} title={a.title} subtitle={a.subtitle} icon={a.icon} color={a.color} onPress={() => router.push(a.route as Href)} />
              ))}
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}
