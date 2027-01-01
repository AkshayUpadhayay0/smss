import { useAdmissionSummary } from '../admin/queries';
import { CalendarView } from '../student/CalendarScreen';

/** The school calendar (read only), opening on the SERVER's month. */
export function AdmissionCalendar() {
  const summary = useAdmissionSummary();
  return <CalendarView today={summary.data?.today} loading={summary.isPending} error={summary.error} retry={() => void summary.refetch()} />;
}
