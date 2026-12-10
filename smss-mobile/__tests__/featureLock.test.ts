import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { ApiError, toApiError } from '../src/api/errors';
import { dutyActions, type DutyView } from '../src/features/driver/dutyView';
import { childTabs } from '../src/features/family/rules';
import { featureKeys, onLockRefusal, refreshLocksThenFocus } from '../src/features/lock/refresh';
import { allLocked, FAMILY_TABS, openIn, STUDENT_HOME_FEATURES, STUDENT_TABS, tabHref, TEACHER_HOME_FEATURES, TEACHER_TABS } from '../src/features/lock/rules';

const allShut = openIn([]);
// no garbage-collection timers: they would keep the test worker alive
const newClient = () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false } } });
const shown = (tabs: Record<string, Parameters<typeof tabHref>[1]>, open: ReturnType<typeof openIn>) => Object.keys(tabs).filter((name) => tabHref(open, tabs[name]).href !== null);

describe('every module locked', () => {
  it('teacher and student keep only Home in the tab bar, and are told so on it', () => {
    expect(shown(TEACHER_TABS, allShut)).toEqual([]);
    expect(shown(STUDENT_TABS, allShut)).toEqual([]);
    expect(allLocked(allShut, TEACHER_HOME_FEATURES)).toBe(true);
    expect(allLocked(allShut, STUDENT_HOME_FEATURES)).toBe(true);
  });

  it('a parent keeps Family and Account, and a child keeps Profile and Receipts', () => {
    expect(shown(FAMILY_TABS, allShut)).toEqual([]);
    expect(childTabs([])).toEqual([{ value: 'profile', label: 'Profile' }, { value: 'fees', label: 'Receipts' }]);
  });

  it('the fee tab is called Fees while Fees is open, and every tab shows when the list is not known', () => {
    expect(childTabs(['FEES']).find((t) => t.value === 'fees')?.label).toBe('Fees');
    expect(childTabs(undefined)).toHaveLength(8);
    expect(shown(TEACHER_TABS, openIn(undefined))).toHaveLength(4);
    expect(allLocked(openIn(['LEAVE']), TEACHER_HOME_FEATURES)).toBe(false);
  });
});

describe('driver with Live Tracking locked', () => {
  const off: DutyView = { kind: 'OFF' };
  it('cannot start or resume a trip and is not asked to set up location', () => {
    expect(dutyActions(off, false)).toEqual({ start: false, resume: false, end: false, setup: false });
    expect(dutyActions({ kind: 'ENDED', reason: 'SESSION_ENDED' }, false).start).toBe(false);
  });

  it('can always end a running trip', () => {
    expect(dutyActions({ kind: 'SHARING' }, false)).toEqual({ start: false, resume: false, end: true, setup: false });
    expect(dutyActions({ kind: 'NOT_SHARING' }, false)).toEqual({ start: false, resume: false, end: true, setup: false });
  });

  it('keeps today\'s buttons while it is open', () => {
    expect(dutyActions(off, true)).toEqual({ start: true, resume: false, end: false, setup: true });
    expect(dutyActions({ kind: 'NOT_SHARING' }, true)).toEqual({ start: false, resume: true, end: true, setup: true });
  });
});

describe('when the list is read again', () => {
  it('on resume reads it BEFORE the screens are told the app is back', async () => {
    const client = newClient();
    const order: string[] = [];
    let list = ['FEES'];
    const observer = new QueryObserver(client, { queryKey: featureKeys.open, queryFn: async () => { order.push('read'); return list; }, staleTime: Infinity });
    const stop = observer.subscribe(() => {});
    await new Promise((r) => setTimeout(r, 0));
    list = [];
    order.length = 0;

    await refreshLocksThenFocus(client, () => order.push('focus'));

    expect(order).toEqual(['read', 'focus']);
    expect(client.getQueryData(featureKeys.open)).toEqual([]);
    stop();
    client.clear();
  });

  it('resumes at once when nobody is signed in, and is never held by a server that does not answer', async () => {
    const client = newClient();
    const focus = jest.fn();
    await refreshLocksThenFocus(client, focus);
    expect(focus).toHaveBeenCalledTimes(1);

    let calls = 0;
    const observer = new QueryObserver(client, { queryKey: featureKeys.open, queryFn: () => (calls++ === 0 ? Promise.resolve([]) : new Promise<string[]>(() => {})) });
    const stop = observer.subscribe(() => {});
    await new Promise((r) => setTimeout(r, 0));
    await refreshLocksThenFocus(client, focus, 20);
    expect(focus).toHaveBeenCalledTimes(2);
    stop();
    client.clear();
  });

  it('a refused call for a locked feature reads the list again, any other refusal does not', () => {
    const client = newClient();
    const invalidate = jest.spyOn(client, 'invalidateQueries').mockResolvedValue();
    const locked = toApiError(403, { message: 'This feature is only available in the paid version.', code: 'FEATURE_LOCKED' });
    expect(locked.code).toBe('FEATURE_LOCKED');

    onLockRefusal(client, toApiError(403, { message: 'Only a Driver can start duty.' }));
    onLockRefusal(client, new ApiError('network', 'offline'));
    expect(invalidate).not.toHaveBeenCalled();
    onLockRefusal(client, locked);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: featureKeys.open });
    client.clear();
  });
});
