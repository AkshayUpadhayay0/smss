import { useRouter, type Href } from 'expo-router';
import { Chip } from '../../components/Chip';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { ClassGate, type ClassContext } from './ClassGate';
import { useMyClass, useSectionFee } from './queries';
import { Page } from './Page';
import { useIsOpen } from '../lock/queries';
import { Line } from '../student/ui';
import { feeOf, feeTone } from './derive';

function Students({ section, label, onBack }: ClassContext) {
  const router = useRouter();
  const open = useIsOpen();
  const myClass = useMyClass();
  const fees = useSectionFee(section.sectionId, open('FEES'));
  const list = myClass.data?.sections.find((s) => s.sectionId === section.sectionId && s.isClassTeacher)?.students ?? [];
  const fee = fees.data?.monthInAcademicYear ? fees.data : null;
  const waiting = fee ? fee.summary.partial + fee.summary.unpaid + fee.summary.overdue : 0;
  return (
    <Page
      title="Students"
      subtitle={myClass.data ? `${label} · ${list.length} ${list.length === 1 ? 'student' : 'students'}` : label}
      onBack={onBack}
      onRefresh={() => {
        void myClass.refetch();
        if (open('FEES')) void fees.refetch();
      }}
      refreshing={myClass.isRefetching}
    >
      <QueryState loading={myClass.isPending} error={myClass.error} onRetry={() => void myClass.refetch()} empty={list.length === 0 ? { title: 'No students in this class yet', icon: 'users' } : null}>
        {fee ? (
          <Text variant="small">
            {fee.monthLabel} fee: {fee.summary.paid} paid · {waiting} pending
          </Text>
        ) : null}
        {list.map((s) => {
          const status = fee ? feeOf(fee, s.rollNumber, s.fullName) : null;
          return (
            <Line
              key={s.studentId}
              lead={s.rollNumber ?? '–'}
              title={s.fullName}
              subtitle={[s.rollNumber ? `Roll ${s.rollNumber}` : 'No roll number', s.genderName, s.statusName === 'Active' ? null : s.statusName].filter(Boolean).join(' · ')}
              right={status ? <Chip label={status} tone={feeTone(status)} /> : null}
              onPress={() => router.push(`/(teacher)/class/${section.sectionId}/student/${encodeURIComponent(s.studentId)}` as Href)}
            />
          );
        })}
      </QueryState>
    </Page>
  );
}

export function ClassStudents({ sectionId }: { sectionId: number }) {
  return (
    <ClassGate sectionId={sectionId} title="Students">
      {(context) => <Students {...context} />}
    </ClassGate>
  );
}
