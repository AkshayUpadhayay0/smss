import { useQuery } from '@tanstack/react-query';
import { Linking, StyleSheet, View } from 'react-native';
import * as teacher from '../../api/teacher';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { palette } from '../../components/look/theme';
import { Panel } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { Text } from '../../components/Text';
import { formatFull } from '../../lib/dates';
import { initials } from '../../lib/format';
import { useIsOpen } from '../lock/queries';
import { ClassGate, type ClassContext } from './ClassGate';
import { feeOf, feeTone } from './derive';
import { Page } from './Page';
import { teacherKeys, useReportOptions, useSectionFee } from './queries';

// the server sends relationships in capitals ("FATHER")
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="small" color={palette.muted}>
        {label}
      </Text>
      <Text variant="body" weight="semibold" color={palette.ink} style={styles.value}>
        {value}
      </Text>
    </View>
  );
}

function Profile({ section, label, dashboard, onBack, studentId }: ClassContext & { studentId: string }) {
  const open = useIsOpen();
  const profile = useQuery({ queryKey: teacherKeys.student(section.sectionId, studentId), queryFn: () => teacher.getClassStudent(studentId) });
  const options = useReportOptions(dashboard.academicYearId);
  const year = options.data?.years.find((y) => y.academicYearId === dashboard.academicYearId);
  const from = year?.startDate.slice(0, 10) ?? '';
  const attendance = useQuery({
    queryKey: teacherKeys.studentAttendance(studentId, from, dashboard.today),
    queryFn: () => teacher.getStudentAttendance(studentId, from, dashboard.today),
    enabled: open('ATTENDANCE') && !!from,
  });
  const fees = useSectionFee(section.sectionId, open('FEES'));
  const p = profile.data;
  const fee = p && fees.data?.monthInAcademicYear ? feeOf(fees.data, p.rollNumber, p.fullName) : null;
  const percent = attendance.data?.summary.presentPercentage;
  const guardian = p ? (p.guardians.find((g) => g.isPrimary) ?? p.guardians[0]) : undefined;

  return (
    <Page title="Student profile" subtitle={label} onBack={onBack} onRefresh={() => void profile.refetch()} refreshing={profile.isRefetching}>
      <QueryState loading={profile.isPending} error={profile.error} onRetry={() => void profile.refetch()}>
        {p ? (
          <>
            <Panel style={styles.who}>
              <View style={styles.avatar}>
                <Text variant="title" color={palette.primary}>
                  {initials(p.fullName)}
                </Text>
              </View>
              <Text variant="title" color={palette.ink}>
                {p.fullName}
              </Text>
              <Text variant="small" color={palette.muted}>
                {p.rollNumber ? `Roll ${p.rollNumber} · ` : ''}
                {label}
              </Text>
              {/* a Chip aligns itself to the start: the wrapper keeps it centred */}
              {fee ? <View><Chip label={`${fees.data!.monthLabel}: ${fee}`} tone={feeTone(fee)} /></View> : null}
            </Panel>
            <Panel style={{ gap: 12 }}>
              {open('ATTENDANCE') ? <Row label="Attendance this year" value={percent === undefined ? null : percent === null ? 'Not marked' : `${percent}%`} /> : null}
              <Row label="Student ID" value={p.studentId} />
              <Row label="Admission no." value={p.admissionNumber} />
              <Row label="Gender" value={p.genderName} />
              <Row label="Blood group" value={p.bloodGroupName} />
              <Row label="Date of birth" value={formatFull(p.dateOfBirth.slice(0, 10))} />
              {p.guardians.map((g) => (
                <Row key={g.guardianId} label={titleCase(g.relationship)} value={[g.fullName, g.mobileNumber].filter(Boolean).join(' · ')} />
              ))}
            </Panel>
            {guardian?.mobileNumber ? <Button title="Call guardian" icon="phone" onPress={() => void Linking.openURL(`tel:${guardian.mobileNumber}`)} /> : null}
          </>
        ) : null}
      </QueryState>
    </Page>
  );
}

export function TeacherStudentProfile({ sectionId, studentId }: { sectionId: number; studentId: string }) {
  return (
    <ClassGate sectionId={sectionId} title="Student profile">
      {(context) => <Profile key={studentId} {...context} studentId={studentId} />}
    </ClassGate>
  );
}

const styles = StyleSheet.create({
  who: { alignItems: 'center', gap: 4 },
  avatar: { width: 72, height: 72, borderRadius: 24, backgroundColor: palette.tint, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  value: { flex: 1, textAlign: 'right' },
});
