import { CalendarView } from '../student/CalendarScreen';
import { useTeacherDashboard } from './queries';

/** The school calendar (read only), opening on the SERVER's month. */
export function TeacherCalendar() {
  const dashboard = useTeacherDashboard();
  return <CalendarView today={dashboard.data?.today} loading={dashboard.isPending} error={dashboard.error} retry={() => void dashboard.refetch()} />;
}
