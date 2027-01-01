import { OnlyOpen } from '../../src/features/lock/components';
import { TeacherTimetable } from '../../src/features/teacher/TimetableScreen';

export default function Route() {
  return (
    <OnlyOpen feature="TIMETABLE" home="/(teacher)/(tabs)">
      <TeacherTimetable />
    </OnlyOpen>
  );
}
