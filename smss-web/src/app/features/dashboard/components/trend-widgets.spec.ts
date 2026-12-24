import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ApexOptions } from 'ng-apexcharts';
import { environment } from '../../../../environments/environment';
import { clearSessions, makeUser, seedSession } from '../../../core/testing/auth-test-utils';
import { AttendanceTrend, FeeTrend } from '../models/school-admin-trend.model';
import { attendanceAreaOptions, attendanceSummary, dayLabel, feeBarOptions, feeSummary, tint, trendEmptyText } from '../utils/school-admin-trend-charts';
import { AttendanceTrendWidgetComponent } from './attendance-trend-widget/attendance-trend-widget.component';
import { ChartHostComponent } from './chart/chart.component';
import { FeeTrendWidgetComponent } from './fee-trend-widget/fee-trend-widget.component';

const BASE = `${environment.apiUrl}/api/Dashboard/school-admin`;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });

@Component({ selector: 'app-chart', changeDetection: ChangeDetectionStrategy.OnPush, template: '<span class="chart-stub"></span>' })
class StubChartComponent {
  readonly options = input.required<ApexOptions>();
  readonly label = input('Chart');
}

const SESSION = { academicYearId: 3, name: '2026-27', isCurrent: true, isClosed: false } as never;
const att = (over: Partial<AttendanceTrend> = {}): AttendanceTrend => ({
  today: '2026-12-23', session: SESSION, daysMarked: 2, averagePercent: 80, emptyReason: null,
  days: [
    { date: '2026-12-22', marked: 10, present: 9, presentPercent: 90 },
    { date: '2026-12-23', marked: 0, present: 0, presentPercent: null },
  ], ...over,
});
const fee = (over: Partial<FeeTrend> = {}): FeeTrend => ({
  today: '2026-12-23', session: SESSION, viewedMonth: '2026-12-01', emptyReason: null,
  months: [
    { month: '2026-11-01', label: 'Nov 2026', amount: 300, isCurrent: false },
    { month: '2026-12-01', label: 'Dec 2026', amount: 1650.5, isCurrent: true },
  ], ...over,
});

describe('trend chart builders', () => {
  it('labels a day without a Date object', () => expect(dayLabel('2026-12-08')).toBe('8 Dec'));
  it('lightens a colour and leaves a non-hex value alone', () => {
    expect(tint('#000000', 1)).toBe('#ffffff');
    expect(tint('var(--x)', 0.5)).toBe('var(--x)');
  });
  it('words for each empty reason', () => {
    expect(trendEmptyText('NO_YEAR')).toContain('academic year');
    expect(trendEmptyText('NO_FEE_SETUP', '2026-27')).toContain('2026-27');
  });
  it('attendance: an unmarked day is a gap (null), never 0', () => {
    const o = attendanceAreaOptions(att());
    expect((o.series as { data: (number | null)[] }[])[0].data).toEqual([90, null]);
  });
  it('fees: only the current month has the strong colour; tooltip is exact paise', () => {
    const o = feeBarOptions(fee());
    const colors = o.colors as string[];
    expect(colors[1]).toBe('#7c5cfc');
    expect(colors[0]).not.toBe(colors[1]);
    const f = (o.tooltip as { y: { formatter: (v: number) => string } }).y.formatter;
    expect(f(1650.5)).toContain('1,650.50');
  });
});

describe('trend widgets', () => {
  let http: HttpTestingController;
  function setup<T>(cmp: new () => T): ComponentFixture<T> {
    clearSessions();
    seedSession({ user: makeUser({ schoolId: 'S', userType: 'School Id', roles: ['School Admin'] }) });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.overrideComponent(cmp as never, { remove: { imports: [ChartHostComponent] }, add: { imports: [StubChartComponent] } });
    http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(cmp);
    (f.componentRef as { setInput: (n: string, v: unknown) => void }).setInput('yearId', 3);
    f.detectChanges();
    TestBed.tick();
    f.detectChanges();
    return f;
  }
  const html = (f: ComponentFixture<unknown>) => f.nativeElement as HTMLElement;
  afterEach(() => { http.verify(); clearSessions(); });

  it('attendance: skeleton, then chart with average badge; asks for the viewed year', () => {
    const f = setup(AttendanceTrendWidgetComponent);
    expect(html(f).querySelector('[data-state=loading]')).not.toBeNull();
    const r = http.expectOne((q) => q.url === `${BASE}/attendance-trend`);
    expect(r.request.params.get('academicYearId')).toBe('3');
    r.flush(env(att()));
    f.detectChanges();
    expect(html(f).querySelector('.chart-stub')).not.toBeNull();
    expect(html(f).querySelector('[data-badge=average]')?.textContent).toContain('Avg 80');
    expect(html(f).querySelector('[data-badge=average]')?.textContent).toContain('2 days marked');
  });

  it('attendance: no marked day says so in words and draws no chart', () => {
    const f = setup(AttendanceTrendWidgetComponent);
    http.expectOne((q) => q.url === `${BASE}/attendance-trend`).flush(env(att({ emptyReason: 'OUTSIDE_YEAR', days: [], daysMarked: 0, averagePercent: null })));
    f.detectChanges();
    expect(html(f).querySelector('[data-state=empty]')?.textContent).toContain('outside the academic year');
    expect(html(f).querySelector('.chart-stub')).toBeNull();
  });

  it('attendance: marked days can all be unmarked (no badge, chart still drawn as gaps)', () => {
    const f = setup(AttendanceTrendWidgetComponent);
    http.expectOne((q) => q.url === `${BASE}/attendance-trend`).flush(env(att({ averagePercent: null, daysMarked: 0 })));
    f.detectChanges();
    expect(html(f).querySelector('[data-badge=average]')).toBeNull();
  });

  it('attendance: an error shows Try again, and retry asks again', () => {
    const f = setup(AttendanceTrendWidgetComponent);
    http.expectOne((q) => q.url === `${BASE}/attendance-trend`).flush({}, { status: 500, statusText: 'x' });
    f.detectChanges();
    expect(html(f).querySelector('[data-state=error]')).not.toBeNull();
    (html(f).querySelector('[data-state=error] button') as HTMLButtonElement).click();
    http.expectOne((q) => q.url === `${BASE}/attendance-trend`).flush(env(att()));
    f.detectChanges();
    expect(html(f).querySelector('.chart-stub')).not.toBeNull();
  });

  it('attendance: a FEATURE_LOCKED answer removes the widget (no error)', () => {
    const f = setup(AttendanceTrendWidgetComponent);
    http.expectOne((q) => q.url === `${BASE}/attendance-trend`).flush({ code: 'FEATURE_LOCKED' }, { status: 403, statusText: 'Forbidden' });
    f.detectChanges();
    expect(html(f).querySelector('app-dash-panel')).toBeNull();
  });

  it('fees: chart for the viewed year', () => {
    const f = setup(FeeTrendWidgetComponent);
    const r = http.expectOne((q) => q.url === `${BASE}/fee-trend`);
    expect(r.request.params.get('academicYearId')).toBe('3');
    r.flush(env(fee()));
    f.detectChanges();
    expect(html(f).querySelector('.chart-stub')).not.toBeNull();
  });

  it('fees: no fee setup is an empty state naming the year', () => {
    const f = setup(FeeTrendWidgetComponent);
    http.expectOne((q) => q.url === `${BASE}/fee-trend`).flush(env(fee({ emptyReason: 'NO_FEE_SETUP', months: [] })));
    f.detectChanges();
    expect(html(f).querySelector('[data-state=empty]')?.textContent).toContain('2026-27');
  });

  it('fees: an error is its own and locked removes the widget', () => {
    const f = setup(FeeTrendWidgetComponent);
    http.expectOne((q) => q.url === `${BASE}/fee-trend`).flush({}, { status: 500, statusText: 'x' });
    f.detectChanges();
    expect(html(f).querySelector('[data-state=error]')).not.toBeNull();
    (html(f).querySelector('[data-state=error] button') as HTMLButtonElement).click();
    http.expectOne((q) => q.url === `${BASE}/fee-trend`).flush({ code: 'FEATURE_LOCKED' }, { status: 403, statusText: 'Forbidden' });
    f.detectChanges();
    expect(html(f).querySelector('app-dash-panel')).toBeNull();
  });
});

describe('chart text alternatives', () => {
  it('attendance: average, lowest and latest day in one sentence; an unmarked period says so', () => {
    const t = { averagePercent: 90, daysMarked: 2, emptyReason: null, days: [
      { date: '2026-12-08', present: 8, marked: 10, presentPercent: 80 },
      { date: '2026-12-09', present: 10, marked: 10, presentPercent: 100 },
      { date: '2026-12-10', present: 0, marked: 0, presentPercent: null },
    ] } as unknown as AttendanceTrend;
    const s = attendanceSummary(t);
    expect(s).toContain('average 90%');
    expect(s).toContain('Lowest 80% on 8 Dec');
    expect(s).toContain('Latest 100% on 9 Dec');
    expect(attendanceSummary({ ...t, days: [], averagePercent: null } as unknown as AttendanceTrend)).toContain('no day has been marked');
  });
  it('fees: names the current month and the highest month', () => {
    const t = { months: [{ label: 'Nov 2026', amount: 500000, isCurrent: false }, { label: 'Dec 2026', amount: 100000, isCurrent: true }] } as unknown as FeeTrend;
    const s = feeSummary(t);
    expect(s).toContain('Dec 2026');
    expect(s).toContain('Highest month Nov 2026');
  });
});
