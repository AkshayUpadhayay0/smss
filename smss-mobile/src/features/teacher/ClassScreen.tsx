import { useQueryClient } from '@tanstack/react-query';
import { Screen } from '../../components/Screen';
import { ClassGate } from './ClassGate';
import { ClassWorkspace } from './ClassWorkspace';

/** One class, opened from "My Classes". */
export function ClassScreen({ sectionId }: { sectionId: number }) {
  const client = useQueryClient();
  return (
    <ClassGate sectionId={sectionId} title="Class">
      {({ section, label, onBack }) => (
        <Screen title={label} subtitle="Class teacher" onBack={onBack} edges={['top', 'left', 'right', 'bottom']} onRefresh={() => void client.invalidateQueries({ queryKey: ['teacher'] })}>
          <ClassWorkspace section={section} />
        </Screen>
      )}
    </ClassGate>
  );
}
