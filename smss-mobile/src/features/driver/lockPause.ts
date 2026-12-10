// Live Tracking locked and unlocked again while a trip is open (pure, unit-tested). Locking stops the location service but KEEPS the trip's token; unlocking restarts
// the service with that same token. It never calls /start, so it cannot open a new trip: a trip that has ended or expired meanwhile is refused at its first update.

export interface LockPauseDeps<Me extends { duty: { onDuty: boolean } }> {
  pausedByLock(): Promise<boolean>;
  markPaused(): Promise<void>;
  clearPaused(): Promise<void>;
  readToken(): Promise<string | null>;
  stopService(): Promise<void>;
  /** The server's CURRENT view, not a cached one. */
  fetchMe(): Promise<Me>;
  startSharing(me: Me): Promise<void>;
}

export async function pauseSharing<Me extends { duty: { onDuty: boolean } }>(deps: LockPauseDeps<Me>): Promise<void> {
  await deps.markPaused(); // first: a service that stops and is not marked would wait for a tap
  await deps.stopService();
}

/** True when sharing was restarted. Only for a pause made by the lock: any other stop still asks the driver. */
export async function resumePausedSharing<Me extends { duty: { onDuty: boolean } }>(deps: LockPauseDeps<Me>): Promise<boolean> {
  if (!(await deps.pausedByLock()) || !(await deps.readToken())) return false;
  const me = await deps.fetchMe();
  if (!me.duty.onDuty) return false;
  await deps.startSharing(me);
  await deps.clearPaused();
  return true;
}
