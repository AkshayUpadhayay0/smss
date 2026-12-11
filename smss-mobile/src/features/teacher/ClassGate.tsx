import { useRouter } from 'expo-router';
import { Fragment, type ReactNode } from 'react';
import type { TeacherDashboard, TeacherSection } from '../../api/teacher';
import { QueryState } from '../../components/QueryState';
import { Screen } from '../../components/Screen';
import { classLabel } from '../../lib/format';
import { useTeacherDashboard } from './queries';

export interface ClassContext {
  section: TeacherSection;
  label: string;
  dashboard: TeacherDashboard;
  onBack: () => void;
}

/**
 * The door to every screen of one class. It opens only for a class in the teacher's own classTeacherOf (even for a School Admin who also
 * teaches), and keys what is inside by the section: switching class starts a fresh screen, with nothing of the previous one left on it.
 */
export function ClassGate({ sectionId, title, children }: { sectionId: number; title: string; children: (context: ClassContext) => ReactNode }) {
  const router = useRouter();
  const dashboard = useTeacherDashboard();
  const d = dashboard.data;
  const section = d?.classTeacherOf.find((s) => s.sectionId === sectionId);
  const onBack = () => router.back();

  if (d && section) return <Fragment key={sectionId}>{children({ section, label: classLabel(section.className, section.sectionName) ?? 'Your class', dashboard: d, onBack })}</Fragment>;

  const unavailable = d?.partsUnavailable.includes('classTeacherOf');
  return (
    <Screen title={title} onBack={onBack} edges={['top', 'left', 'right', 'bottom']} onRefresh={() => void dashboard.refetch()} refreshing={dashboard.isRefetching}>
      <QueryState
        loading={dashboard.isPending}
        error={dashboard.error}
        onRetry={() => void dashboard.refetch()}
        empty={
          unavailable
            ? { title: 'Your classes are unavailable right now', message: 'Pull down to try again.', icon: 'alert-circle' }
            : { title: 'This is not one of your classes', message: 'You can open only the classes you are class teacher of.', icon: 'lock' }
        }
      >
        {null}
      </QueryState>
    </Screen>
  );
}
