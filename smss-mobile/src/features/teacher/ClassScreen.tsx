import { useQueryClient } from '@tanstack/react-query';
import { ClassGate } from './ClassGate';
import { ClassWorkspace } from './ClassWorkspace';
import { Page } from './Page';

/** One class, opened from "My Classes". */
export function ClassScreen({ sectionId }: { sectionId: number }) {
  const client = useQueryClient();
  return (
    <ClassGate sectionId={sectionId} title="Class">
      {({ section, label, onBack }) => (
        <Page title={label} subtitle="Class teacher" onBack={onBack} onRefresh={() => void client.invalidateQueries({ queryKey: ['teacher'] })}>
          <ClassWorkspace section={section} />
        </Page>
      )}
    </ClassGate>
  );
}
