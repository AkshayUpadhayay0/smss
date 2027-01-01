import { QueryClient, QueryObserver } from '@tanstack/react-query';
import type { SchoolAdminDashboard } from '../src/api/admin';
import { ApiError, toApiError } from '../src/api/errors';
import { adminView, headTiles } from '../src/features/admin/derive';
import { createDutyStore } from '../src/features/driver/dutyStore';
import { dutyActions, type DutyView } from '../src/features/driver/dutyView';
import { pauseSharing, resumePausedSharing, type LockPauseDeps } from '../src/features/driver/lockPause';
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

describe('School Admin home under the lock', () => {
  const d: SchoolAdminDashboard = {
    today: '2026-12-10', monthStart: '2026-12-01', monthEnd: '2026-12-31', session: { academicYearId: 1, name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' },
    totalStudents: 40, studentsPaidThisMonth: 10, studentsNotPaidThisMonth: 30, feeCollectedThisMonth: 100, feeOutstandingThisMonth: 200, incomeThisMonth: 100, incomeThisSession: 500,
    expensesSetUp: true, expensesThisMonth: 50, expensesThisSession: 90, money: { salaryThisMonth: 20, salaryThisSession: 40, moneyInThisMonth: 100, netThisMonth: 50 },
    attendanceMarkedToday: 30, attendancePresentToday: 28, newAdmissionsThisSession: 3,
    employees: { total: 8, teachers: 5, accountants: 1, admissionStaff: 1, drivers: 1, other: 0 }, activeVehicles: 2,
  };
  const ids = (cards: { id: string }[]) => cards.map((c) => c.id);
  const everything = ['STUDENTS', 'EMPLOYEES', 'TRANSPORT', 'FINANCE', 'FEES', 'ATTENDANCE'];
  const without = (code: string) => {
    const open = openIn(everything.filter((c) => c !== code));
    return { tiles: ids(headTiles(d, open)), month: ids(adminView(d, open).month), year: ids(adminView(d, open).year) };
  };

  it('with every module locked keeps only the student total', () => {
    expect(ids(headTiles({ ...d, financeLocked: true }, allShut))).toEqual(['total-students']);
    const v = adminView({ ...d, financeLocked: true }, allShut);
    expect([...v.month, ...v.year]).toEqual([]);
  });

  it('each lock takes only its own figures', () => {
    expect(without('FEES').tiles).toEqual(['total-students', 'employees', 'attendance', 'pending-admissions']);
    expect(without('FEES').month).toEqual(['expenses-month', 'net-month']);
    expect(without('FINANCE').month).toEqual(['paid', 'not-paid', 'outstanding', 'income-month']);
    expect(without('FINANCE').year).toEqual(['income-session', 'new-admissions']);
    expect(without('ATTENDANCE').tiles).not.toContain('attendance');
    expect(without('STUDENTS').tiles).not.toContain('pending-admissions');
    expect(without('STUDENTS').year).not.toContain('new-admissions');
    expect(without('EMPLOYEES').tiles).not.toContain('employees');
  });

  it('shows everything when nothing is locked', () => {
    expect(headTiles(d, openIn(everything))).toHaveLength(6);
    const v = adminView(d, openIn(everything));
    expect(v.month).toHaveLength(6);
    expect(v.year).toHaveLength(3);
  });
});

describe('Live Tracking unlocked again while the trip is still open', () => {
  function phone(onDuty = true) {
    const data = new Map<string, string>();
    const store = createDutyStore({ get: async (k) => data.get(k) ?? null, set: async (k, v) => void data.set(k, v), del: async (k) => void data.delete(k) });
    const log: string[] = [];
    const deps: LockPauseDeps<{ duty: { onDuty: boolean } }> = {
      pausedByLock: store.pausedByLock, markPaused: store.markPaused, clearPaused: store.clearPaused, readToken: store.readToken,
      stopService: async () => void log.push('stop'),
      fetchMe: async () => ({ duty: { onDuty } }),
      startSharing: async () => void log.push('start'),
    };
    return { store, deps, log };
  }

  it('carries on with the same trip token, without a tap', async () => {
    const { store, deps, log } = phone();
    await store.writeToken('trip-1');
    await pauseSharing(deps);
    expect(await store.readToken()).toBe('trip-1');

    expect(await resumePausedSharing(deps)).toBe(true);

    expect(log).toEqual(['stop', 'start']);
    expect(await store.readToken()).toBe('trip-1');
    expect(await resumePausedSharing(deps)).toBe(false); // once
  });

  it('starts nothing when the trip has ended, or when sharing stopped for another reason', async () => {
    const ended = phone(false);
    await ended.store.writeToken('trip-1');
    await pauseSharing(ended.deps);
    expect(await resumePausedSharing(ended.deps)).toBe(false);

    const crashed = phone();
    await crashed.store.writeToken('trip-1'); // no lock pause: the driver is asked, as before
    expect(await resumePausedSharing(crashed.deps)).toBe(false);
    expect([...ended.log, ...crashed.log]).toEqual(['stop']);
  });
});
