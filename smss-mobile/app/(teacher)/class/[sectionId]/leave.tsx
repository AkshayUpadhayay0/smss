import { useLocalSearchParams } from 'expo-router';
import { OnlyOpen } from '../../../../src/features/lock/components';
import { ClassGate } from '../../../../src/features/teacher/ClassGate';
import { ClassLeave } from '../../../../src/features/teacher/LeaveTab';

export default function Route() {
  const { sectionId } = useLocalSearchParams<{ sectionId: string }>();
  return (
    <OnlyOpen feature="LEAVE" home="/(teacher)/(tabs)">
      <ClassGate sectionId={Number(sectionId)} title="Student leave">
        {({ section, label, onBack }) => <ClassLeave sectionId={section.sectionId} label={label} onBack={onBack} />}
      </ClassGate>
    </OnlyOpen>
  );
}
