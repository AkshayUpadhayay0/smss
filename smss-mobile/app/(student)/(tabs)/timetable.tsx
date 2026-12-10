import { StudentTimetable } from '../../../src/features/student/TimetableScreen';
import { OnlyOpen } from '../../../src/features/lock/components';

export default function TimetableTab() {
  return (
    <OnlyOpen feature="TIMETABLE" home="/(student)/(tabs)">
      <StudentTimetable />
    </OnlyOpen>
  );
}
