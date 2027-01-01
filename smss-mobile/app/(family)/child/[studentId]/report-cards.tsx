import { OnlyOpen } from '../../../../src/features/lock/components';
import { StudentReportCards } from '../../../../src/features/student/ReportCardsScreen';

export default function Route() {
  return (
    <OnlyOpen feature="EXAMINATIONS" home="/(family)/(tabs)">
      <StudentReportCards />
    </OnlyOpen>
  );
}
