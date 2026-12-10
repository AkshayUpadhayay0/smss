import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, shareReplay, tap, timeout } from 'rxjs';
import { FEATURE_LOCKED_MESSAGE, FeatureCode, featureForUrl } from '../config/features';
import { ROLES } from '../config/route-roles';
import { AuthService } from './auth.service';
import { ApiService } from './api.service';
import { ConfirmDialogService } from './confirm-dialog.service';

/**
 * Which features the signed-in user's school has open (GET api/SchoolFeatures/my), read once per signed-in user and again after a FEATURE_LOCKED answer.
 * Nothing is "locked" until the server has said so: if the list cannot be read the screens stay as they are and the API still refuses.
 */
@Injectable({ providedIn: 'root' })
export class FeatureService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(ConfirmDialogService);

  private readonly state = signal<{ key: string; open: ReadonlySet<string> } | null>(null);
  private pending: { key: string; load: Observable<void> } | null = null;

  /** Whose list this is: null for a signed-out user, the Super Admin and an account without a school (nothing to read). */
  private readonly key = computed(() => {
    const user = this.auth.user();
    return !user?.schoolId || this.auth.currentUserRoles().includes(ROLES.SUPER_ADMIN) ? null : `${user.schoolId}|${user.orgUserId}`;
  });

  /** Staff see a locked item with a lock; students and parents do not see it at all. */
  readonly isStaff = computed(() => !this.auth.currentUserRoles().some((r) => r === ROLES.STUDENT || r === ROLES.GUARDIAN));

  isLocked(code: FeatureCode): boolean {
    const state = this.state();
    return !!state && state.key === this.key() && !state.open.has(code);
  }

  isRouteLocked(url: string): boolean {
    const code = featureForUrl(url);
    return !!code && this.isLocked(code);
  }

  /** Completes once the list is known (or could not be read). Never errors. */
  ensureLoaded(): Observable<void> {
    const key = this.key();
    if (!key || this.state()?.key === key) return of(undefined);
    return this.load(key);
  }

  reload(): void {
    const key = this.key();
    if (key) this.load(key).subscribe();
  }

  /** The popup behind a locked menu entry. */
  showLocked(): void {
    void this.dialog.confirm({ title: 'Paid feature', message: FEATURE_LOCKED_MESSAGE, confirmText: 'OK', cancelText: '' });
  }

  private load(key: string): Observable<void> {
    if (this.pending?.key === key) return this.pending.load;
    const load = this.api.get<string[]>('/api/SchoolFeatures/my', undefined, { skipErrorToast: true }).pipe(
      timeout(10000), // the route guard waits for this: an API that does not answer must not freeze navigation
      tap((open) => this.state.set({ key, open: new Set(open) })),
      map(() => undefined),
      catchError(() => of(undefined)),
      finalize(() => (this.pending = null)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.pending = { key, load };
    return load;
  }
}

/** For screens: `protected readonly open = injectOpen();` then `@if (open('FEES'))`. Reactive: it reads the loaded list's signal. */
export function injectOpen(): (code: FeatureCode) => boolean {
  const features = inject(FeatureService);
  return (code) => !features.isLocked(code);
}
