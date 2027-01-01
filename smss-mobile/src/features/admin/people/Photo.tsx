import { useState } from 'react';
import type { PickedFile } from '../../../api/teacher';
import { Button } from '../../../components/Button';
import { FileField } from '../../../components/FileField';
import { ErrorLine, LinkButton, useAdminAction } from '../daily/parts';
import { palette } from '../../../components/look/theme';
import { confirm, Panel } from '../../../components/look/ui';

const notAnImage = (f: PickedFile | null) => (f && !f.mimeType.startsWith('image/') ? 'Choose a photo (PNG, JPG or WEBP).' : null);

export function PhotoEditor({ hasPhoto, upload, remove, noun = 'photo' }: { hasPhoto: boolean; upload: (f: PickedFile) => Promise<unknown>; remove: () => Promise<unknown>; noun?: string }) {
  const [file, setFile] = useState<PickedFile | null>(null);
  const save = useAdminAction(() => upload(file!));
  const drop = useAdminAction(() => remove());
  return (
    <Panel style={{ gap: 12 }}>
      <FileField label={hasPhoto ? `Replace the ${noun}` : `Add a ${noun}`} value={file} onChange={setFile} disabled={save.isPending} />
      <ErrorLine error={notAnImage(file) ?? save.error ?? drop.error} />
      {file ? <Button title={`Upload ${noun}`} variant="secondary" disabled={!!notAnImage(file)} loading={save.isPending} onPress={() => save.mutate(undefined, { onSuccess: () => setFile(null) })} /> : null}
      {hasPhoto ? <LinkButton title={`Remove ${noun}`} color={palette.red} disabled={drop.isPending} onPress={() => confirm(`Remove the ${noun}?`, '', 'Remove', () => drop.mutate(undefined))} /> : null}
    </Panel>
  );
}
