import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import * as teacher from '../../api/teacher';
import { Button } from '../../components/Button';
import { confirm, useCloseOnBack } from '../../components/look/ui';
import { QueryState } from '../../components/QueryState';
import { formatShort } from '../../lib/dates';
import { classLabel } from '../../lib/format';
import { Line } from '../student/ui';
import { NewAssessment } from './NewAssessment';
import { Page } from './Page';
import { teacherKeys } from './queries';

/** Class tests this teacher recorded, and the form for a new one. */
export function TeacherAssessments() {
  const [adding, setAdding] = useState(false);
  const close = useCallback(() => setAdding(false), []);
  // the phone's back button must not silently drop a half-typed test
  const leave = useCallback(() => confirm('Leave this test?', 'What you typed and did not save is lost.', 'Leave', close), [close]);
  useCloseOnBack(adding, leave);
  const list = useQuery({ queryKey: teacherKeys.assessments, queryFn: teacher.getMyAssessments });

  if (adding) return <NewAssessment onBack={close} />;

  const tests = list.data ?? [];
  return (
    <Page title="Assessments" subtitle="Class tests and activities" onRefresh={() => void list.refetch()} refreshing={list.isRefetching}>
      <Button title="New assessment" icon="plus" onPress={() => setAdding(true)} />
      <QueryState
        loading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        empty={tests.length === 0 ? { title: 'No class tests yet', message: 'Tests you record will show up here.', icon: 'award' } : null}
      >
        {tests.map((t) => (
          <Line
            key={t.assessmentId}
            icon="award"
            color="#6D28D9"
            title={t.title}
            subtitle={`${classLabel(t.className, t.sectionName)} · ${t.subjectName} · ${t.assessmentTypeName}\n${formatShort(t.testDate.slice(0, 10))} · out of ${t.maxMarks} · ${t.studentCount} students${t.absentCount ? `, ${t.absentCount} absent` : ''}`}
          />
        ))}
      </QueryState>
    </Page>
  );
}
