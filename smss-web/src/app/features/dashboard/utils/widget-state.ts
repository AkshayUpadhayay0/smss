import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, map, of, startWith } from 'rxjs';
import { FEATURE_LOCKED_CODE } from '../../../core/config/features';

/** What one dashboard widget is showing. A widget has its own state, so one failing never touches the page or the other widgets. */
export type WidgetState<T> =
  | { kind: 'loading' }
  | { kind: 'ready'; data: T }
  | { kind: 'empty'; message: string }
  | { kind: 'error' }
  | { kind: 'locked' };

/** The school's feature was locked after the page read the list: the widget disappears (it is not an error). */
export function isFeatureLocked(error: unknown): boolean {
  return error instanceof HttpErrorResponse && (error.error as { code?: string } | null)?.code === FEATURE_LOCKED_CODE;
}

/**
 * One widget's life as a stream: loading first, then ready (or empty when <paramref name="emptyText"/> says so), error, or locked. Each widget owns its own stream,
 * so a failure here can never reach another widget or the page.
 */
export function loadWidget<T>(source: Observable<T>, emptyText: (data: T) => string | null = () => null): Observable<WidgetState<T>> {
  return source.pipe(
    map((data): WidgetState<T> => {
      const message = emptyText(data);
      return message != null ? { kind: 'empty', message } : { kind: 'ready', data };
    }),
    catchError((e): Observable<WidgetState<T>> => of(isFeatureLocked(e) ? { kind: 'locked' } : { kind: 'error' })),
    startWith<WidgetState<T>>({ kind: 'loading' }),
  );
}
