import { OnlyOpen } from '../../../../../src/features/lock/components';
import { StudentTimetable } from '../../../../../src/features/student/TimetableScreen';

export default function Route() {
  return (
    <OnlyOpen feature="TIMETABLE" home="/(family)/(tabs)">
      <StudentTimetable />
    </OnlyOpen>
  );
}
