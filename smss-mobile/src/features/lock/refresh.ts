import type { QueryClient } from '@tanstack/react-query';
import { ApiError } from '../../api/errors';

// When the school's feature list is read again (unit-tested). A launch starts with an empty cache; a resume goes through refreshLocksThenFocus.

export const featureKeys = { open: ['features', 'open'] as const };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * On resume the list is read FIRST and only then are the screens told the app is in front again, so no screen of a feature that was locked meanwhile asks for its data.
 * A slow or unreachable server never holds the app: after `timeoutMs` it carries on with the list it had.
 */
export async function refreshLocksThenFocus(client: QueryClient, focus: () => void, timeoutMs = 4_000): Promise<void> {
  const known = client.getQueryCache().find({ queryKey: featureKeys.open });
  if (known) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const gaveUp = new Promise<void>((resolve) => (timer = setTimeout(resolve, timeoutMs)));
    await Promise.race([client.refetchQueries({ queryKey: featureKeys.open }), gaveUp]);
    clearTimeout(timer);
    await wait(50); // let the screens re-render, so a newly locked one has switched its queries off
  }
  focus();
}

/** A lock changed while the app was in front and a call was refused: read the list again, so the screen goes away instead of keeping the refusal. */
export function onLockRefusal(client: QueryClient, error: unknown): void {
  if (error instanceof ApiError && error.code === 'FEATURE_LOCKED') void client.invalidateQueries({ queryKey: featureKeys.open });
}
