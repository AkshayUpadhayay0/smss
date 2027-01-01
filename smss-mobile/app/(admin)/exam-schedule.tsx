import { AdminExamSchedule } from '../../src/features/admin/exams/ScheduleScreen';
import { OnlyOpen } from '../../src/features/lock/components';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(admin)">
      <AdminExamSchedule />
    </OnlyOpen>
  );
}
