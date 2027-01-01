import { useRouter, type Href } from 'expo-router';
import { QueryState } from '../../components/QueryState';
import { classLabel } from '../../lib/format';
import { Line } from '../student/ui';
import { NO_CLASS } from './copy';
import { Page } from './Page';
import { useTeacherDashboard } from './queries';

const TITLES = { report: 'Attendance report', students: 'Students' } as const;

/** Home's Report and Students tiles, for a teacher of more than one class: which class? */
export function PickClass({ what }: { what: keyof typeof TITLES }) {
  const router = useRouter();
  const dashboard = useTeacherDashboard();
  const classes = dashboard.data?.classTeacherOf ?? [];
  return (
    <Page title={TITLES[what]} subtitle="Choose a class">
      <QueryState
        loading={dashboard.isPending}
        error={dashboard.error}
        onRetry={() => void dashboard.refetch()}
        empty={classes.length === 0 ? { ...NO_CLASS, icon: 'users' } : null}
      >
        {classes.map((s) => (
          <Line
            key={s.sectionId}
            icon="users"
            color="#6D28D9"
            title={classLabel(s.className, s.sectionName) ?? 'Your class'}
            onPress={() => router.push(`/(teacher)/class/${s.sectionId}/${what}` as Href)}
          />
        ))}
      </QueryState>
    </Page>
  );
}
