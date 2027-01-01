import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { getAdminReportOptions } from '../../../api/adminDaily';
import { messageOf } from '../../../api/errors';
import { getMonthlyReport, monthlyReportPdfPath } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { QueryState } from '../../../components/QueryState';
import { Select } from '../../../components/Select';
import { Text } from '../../../components/Text';
import { openAttendanceReportPdf } from '../../../lib/attachments';
import { formatMonthYear, monthKey, parts, shiftMonth } from '../../../lib/dates';
import { useSchoolAdminDashboard } from '../queries';
import { palette } from '../../../components/look/theme';
import { AppScreen, PageHeader, Panel } from '../../../components/look/ui';
import { ErrorLine, LinkButton, Muted } from './parts';

export function AdminAttendanceReport() {
  const options = useQuery({ queryKey: ['admin', 'report-options'], queryFn: getAdminReportOptions });
  const today = useSchoolAdminDashboard().data?.today;
  const [picked, setPicked] = useState<number | null>(null);
  const [month, setMonth] = useState<{ year: number; month: number } | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const o = options.data;
  const sectionId = picked ?? o?.sections[0]?.sectionId ?? null;
  const year = o?.years.find((y) => y.academicYearId === o.academicYearId);
  const min = year ? parts(year.startDate) : null;
  // the current month, kept inside the academic year being reported
  const end = year && today ? parts(today < year.endDate ? today : year.endDate) : null;
  const shown = month ?? (end ? { year: end.year, month: end.month } : null);
  const report = useQuery({
    queryKey: ['admin', 'report', sectionId, o?.academicYearId, shown?.year, shown?.month],
    queryFn: () => getMonthlyReport(sectionId!, o!.academicYearId, shown!.year, shown!.month),
    enabled: sectionId !== null && !!shown && !!o,
  });
  const r = report.data;

  async function share() {
    setPdfError(null);
    setBusy(true);
    try {
      await openAttendanceReportPdf(monthlyReportPdfPath(sectionId!, o!.academicYearId, shown!.year, shown!.month), sectionId!, `attendance-${shown!.year}-${shown!.month}.pdf`);
    } catch (e) {
      setPdfError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppScreen header={<PageHeader back title="Attendance Report" subtitle="Month by month" />} onRefresh={() => void report.refetch()}>
      <QueryState loading={options.isPending} error={o ? null : options.error} onRetry={() => void options.refetch()}>
        <Select label="Class and section" value={sectionId} onChange={setPicked} emptyText="No sections yet." options={(o?.sections ?? []).map((s) => ({ value: s.sectionId, label: `${s.className} · ${s.sectionName}` }))} />
        {shown && sectionId !== null ? (
          <>
            <View style={styles.months}>
              <LinkButton title="‹ Previous" disabled={!min || monthKey(shown.year, shown.month) <= monthKey(min.year, min.month)} onPress={() => setMonth(shiftMonth(shown.year, shown.month, -1))} />
              <Text variant="body" weight="bold" color={palette.ink}>
                {formatMonthYear(shown.year, shown.month)}
              </Text>
              <LinkButton title="Next ›" disabled={!end || monthKey(shown.year, shown.month) >= monthKey(end.year, end.month)} onPress={() => setMonth(shiftMonth(shown.year, shown.month, 1))} />
            </View>
            <QueryState loading={report.isPending} error={report.error} onRetry={() => void report.refetch()}>
              {r ? (
                <>
                  <Panel style={{ gap: 4 }}>
                    <Text variant="title" color={palette.ink}>
                      {r.summary.averagePercentage === null ? 'Not marked' : `${r.summary.averagePercentage}%`}
                    </Text>
                    <Muted>Average attendance</Muted>
                    <Muted>
                      {r.summary.workingDays} working days · {r.summary.daysNotMarked} not marked · {r.summary.studentsBelowThreshold} below {r.summary.thresholdPercentage}%
                    </Muted>
                  </Panel>
                  {r.students.map((s) => (
                    <Panel key={s.studentId} style={styles.student}>
                      <View style={{ flex: 1 }}>
                        <Text variant="body" weight="semibold" color={palette.ink}>
                          {s.fullName}
                        </Text>
                        <Muted>
                          {s.presentDays} present · {s.absentDays} absent{s.rollNumber ? ` · Roll ${s.rollNumber}` : ''}
                        </Muted>
                      </View>
                      <Text variant="body" weight="bold" color={s.belowThreshold ? palette.red : palette.ink}>
                        {s.percentage === null ? '—' : `${s.percentage}%`}
                      </Text>
                    </Panel>
                  ))}
                  <ErrorLine error={pdfError} />
                  <Button title="Open PDF" icon="share" variant="secondary" loading={busy} onPress={() => void share()} />
                </>
              ) : null}
            </QueryState>
          </>
        ) : null}
      </QueryState>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  months: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  student: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
