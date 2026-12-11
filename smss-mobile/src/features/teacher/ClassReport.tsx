import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { messageOf } from '../../api/errors';
import { monthlyReportPdfPath } from '../../api/teacher';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Chip } from '../../components/Chip';
import { Icon, type IconName } from '../../components/Icon';
import { QueryState } from '../../components/QueryState';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { openAttendanceReportPdf } from '../../lib/attachments';
import { formatMonthYear, monthKey, parts } from '../../lib/dates';
import { colors, MIN_TOUCH } from '../../theme/tokens';
import { ClassGate, type ClassContext } from './ClassGate';
import { reportMonthRange } from './derive';
import { useMonthlyReport, useReportOptions } from './queries';

function Step({ icon, label, disabled, onPress }: { icon: IconName; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} style={[styles.step, disabled && { opacity: 0.35 }]}>
      <Icon name={icon} size={22} color={colors.ink} />
    </Pressable>
  );
}

function Report({ section, label, dashboard, onBack }: ClassContext) {
  const academicYearId = dashboard.academicYearId;
  const options = useReportOptions(academicYearId);
  const range = reportMonthRange(dashboard.today, options.data?.years.find((y) => y.academicYearId === academicYearId)); // the SERVER's today
  const [picked, setPicked] = useState<number | null>(null);
  const wanted = picked ?? monthKey(parts(dashboard.today).year, parts(dashboard.today).month);
  const shown = Math.min(Math.max(wanted, range.min ?? wanted), range.max);
  const year = Math.floor(shown / 12);
  const month = (shown % 12) + 1;
  const report = useMonthlyReport(section.sectionId, academicYearId, year, month);
  const [busy, setBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const summary = report.data?.summary;

  async function download() {
    setBusy(true);
    setPdfError(null);
    try {
      await openAttendanceReportPdf(monthlyReportPdfPath(section.sectionId, academicYearId, year, month), section.sectionId, `attendance-${year}-${month}.pdf`);
    } catch (error) {
      setPdfError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  const go = (to: number) => {
    setPicked(to);
    setPdfError(null);
  };

  return (
    <Screen title="Attendance report" subtitle={label} onBack={onBack} edges={['top', 'left', 'right', 'bottom']} onRefresh={() => void report.refetch()} refreshing={report.isRefetching}>
      <Card style={styles.months}>
        <Step icon="chevron-left" label="Previous month" disabled={range.min !== null && shown <= range.min} onPress={() => go(shown - 1)} />
        <Text variant="heading">{formatMonthYear(year, month)}</Text>
        <Step icon="chevron-right" label="Next month" disabled={shown >= range.max} onPress={() => go(shown + 1)} />
      </Card>
      <QueryState
        loading={report.isPending}
        error={report.error}
        onRetry={() => void report.refetch()}
        empty={report.data && report.data.students.length === 0 ? { title: 'No students in this month', icon: 'users' } : null}
      >
        {summary ? (
          <Card style={{ gap: 4 }}>
            <Text variant="heading">{summary.averagePercentage === null ? 'Nothing marked yet' : `Average attendance ${summary.averagePercentage}%`}</Text>
            <Text variant="small">
              Working days {summary.workingDays} · Not marked {summary.daysNotMarked} · Below {summary.thresholdPercentage}%: {summary.studentsBelowThreshold}
            </Text>
          </Card>
        ) : null}
        <Button title="Download PDF" icon="download" variant="secondary" onPress={() => void download()} loading={busy} />
        {pdfError ? (
          <Text variant="small" color={colors.danger} accessibilityRole="alert">
            {pdfError}
          </Text>
        ) : null}
        {report.data?.students.map((s) => (
          <Card key={s.studentId} style={styles.row}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="heading" style={{ fontSize: 15 }}>
                {s.fullName}
              </Text>
              <Text variant="small">
                {s.rollNumber ? `Roll ${s.rollNumber} · ` : ''}Present {s.presentDays} · Absent {s.absentDays}
                {s.notMarkedDays ? ` · Not marked ${s.notMarkedDays}` : ''}
              </Text>
              {s.belowThreshold && summary ? <Chip label={`Below ${summary.thresholdPercentage}%`} tone="danger" icon="alert-circle" /> : null}
            </View>
            <Text variant="heading">{s.percentage === null ? '—' : `${s.percentage}%`}</Text>
          </Card>
        ))}
      </QueryState>
    </Screen>
  );
}

export function ClassReport({ sectionId }: { sectionId: number }) {
  return (
    <ClassGate sectionId={sectionId} title="Attendance report">
      {(context) => <Report {...context} />}
    </ClassGate>
  );
}

const styles = StyleSheet.create({
  months: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  step: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
