import { dashboard } from './school-admin-dashboard.testing';
import { NET_EXPLAINER, cardTitle, count, employeeDetail, employeeLines, glanceCards, incomeExpenseOptions, inr, isEmptyDashboard, kpiCards, moneyCards, monthLabel, monthParam, percent } from './school-admin-dashboard-format';

describe('school admin dashboard formatting', () => {
  it('formats rupees as whole rupees with Indian grouping, a loss signed in front', () => {
    expect(inr(0)).toBe('₹0');
    expect(inr(2500)).toBe('₹2,500');
    expect(inr(1234567)).toBe('₹12,34,567');
    expect(inr(126680.5)).toBe('₹1,26,681');
    expect(inr(-9800.75)).toBe('-₹9,801');
    expect(inr(-0.2)).toBe('₹0');   // no "-₹0"
  });

  it('groups counts the Indian way', () => {
    expect(count(0)).toBe('0');
    expect(count(126680)).toBe('1,26,680');
  });

  it('writes a percentage to one decimal, without a trailing ".0"', () => {
    expect(percent(28, 30)).toBe('93.3%');
    expect(percent(30, 30)).toBe('100%');
    expect(percent(1, 3)).toBe('33.3%');
    expect(percent(0, 30)).toBe('0%');
  });

  it('names the month from the ISO date and gives the report its yyyy-MM', () => {
    expect(monthLabel('2026-11-01')).toBe('November 2026');
    expect(monthLabel('2027-01-01')).toBe('January 2027');
    expect(monthParam('2026-11-01')).toBe('2026-11');
  });

  describe('key figures', () => {
    const cards = kpiCards(dashboard());
    const byId = (id: string, over = {}) => kpiCards(dashboard(over)).find((c) => c.id === id)!;

    it('are six, in order, each opening its own report or list', () => {
      expect(cards.map((c) => c.id)).toEqual(['total-students', 'employees', 'attendance', 'collected', 'outstanding', 'pending-admissions']);
      expect(cards.map((c) => c.link?.path)).toEqual(['/students', '/employees', '/attendance/report', '/fee-dashboard', '/fee-dashboard', '/admissions']);
    });

    it('show their figures, grouped the Indian way', () => {
      expect(byId('total-students').value).toBe('6');
      expect(byId('total-students', { totalStudents: 126680 }).value).toBe('1,26,680');
      expect(byId('employees').value).toBe('6');
      expect(byId('collected').value).toBe('₹2,500');
      expect(byId('outstanding').value).toBe('₹1,26,681');
      expect(byId('pending-admissions').value).toBe('4');
    });

    it('give the exact paise in the tooltip of every rupee card', () => {
      expect(cardTitle(byId('outstanding'))).toContain('Exact: ₹1,26,680.50.');
      expect(cardTitle(byId('collected'))).toContain('Exact: ₹2,500.00.');
      expect(cardTitle(byId('total-students'))).not.toContain('Exact');
    });

    it("Today's Attendance is a percentage with its counts, and a plain word when nothing is marked", () => {
      expect([byId('attendance').value, byId('attendance').note, byId('attendance').tone]).toEqual(['66.7%', '2 of 3 marked present', 'success']);
      const none = byId('attendance', { attendanceMarkedToday: 0, attendancePresentToday: 0 });
      expect([none.value, none.tone]).toEqual(['Not marked yet', 'neutral']);
      expect(byId('attendance', { monthClamped: true }).value).toBe('Not for this year');
    });

    it('the employee groups are a detail line, empty groups left out', () => {
      expect(byId('employees').detail).toBe('Teachers 2 · Accountants 1 · Admission staff 1 · Drivers 1 · Other staff 1');
      expect(employeeDetail(dashboard({ employees: { total: 3, teachers: 3, accountants: 0, admissionStaff: 0, drivers: 0, other: 0 } }))).toBe('Teachers 3');
    });

    it('is amber only when something is waiting: outstanding fees and pending admissions', () => {
      expect([byId('outstanding').tone, byId('pending-admissions').tone]).toEqual(['warning', 'warning']);
      expect([byId('outstanding', { feeOutstandingYear: 0 }).tone, byId('pending-admissions', { pendingAdmissions: 0 }).tone]).toEqual(['neutral', 'neutral']);
      expect(['total-students', 'employees', 'attendance', 'collected'].map((id) => byId(id).tone)).toEqual(['primary', 'info', 'success', 'success']);
    });

    it('says Unavailable, never 0, when a figure could not be read', () => {
      for (const [id, over] of [['outstanding', { feeOutstandingYear: null }], ['pending-admissions', { pendingAdmissions: null }]] as const) {
        const c = byId(id, over);
        expect([c.value, c.muted]).toEqual(['Unavailable', true]);
      }
    });

    it('a year with no fee items says "No fee structure yet" on the fee cards, not zeros', () => {
      for (const id of ['collected', 'outstanding']) expect(byId(id, { hasFeeSetup: false }).value).toBe('No fee structure yet');
    });

    it('leaves out the cards of a locked module, but never the head count (it just stops being a link)', () => {
      const none = kpiCards(dashboard(), () => false);
      expect(none.map((c) => c.id)).toEqual(['total-students']);
      expect(none[0].link).toBeUndefined();
      expect(kpiCards(dashboard(), (code) => code !== 'FEES').map((c) => c.id)).toEqual(['total-students', 'employees', 'attendance', 'pending-admissions']);
      expect(kpiCards(dashboard(), (code) => code !== 'ATTENDANCE').map((c) => c.id)).not.toContain('attendance');
    });

    it('says in a tooltip what each money card includes, and which year', () => {
      expect(byId('collected').hint).toContain('not voided');
      expect(byId('collected').hint).toContain('not the total cash received');
      expect(byId('collected').note).toBe('November 2026 · 2026-27 fees');
      expect(byId('outstanding').hint).toContain('due or not yet due');
    });
  });

  describe('smaller figures', () => {
    const byId = (id: string, over = {}) => glanceCards(dashboard(over)).find((c) => c.id === id)!;

    it('keep the new admissions and vehicles; pending documents and parent details moved to the alerts', () => {
      expect(glanceCards(dashboard()).map((c) => c.id)).toEqual(['new-admissions', 'vehicles']);
      expect([byId('new-admissions').value, byId('vehicles').value]).toEqual(['3', '2']);
    });

    it('has no vehicles card for a school without vehicles, and no session figure without an academic year', () => {
      expect(glanceCards(dashboard({ activeVehicles: 0 })).map((c) => c.id)).not.toContain('vehicles');
      expect(byId('new-admissions', { session: null, newAdmissionsThisSession: null }).value).toBe('Not set up yet');
    });
  });

  describe('finance cards', () => {
    it('drops the expense and net cards, and keeps the fee ones, while Finance is locked', () => {
      const ids = moneyCards(dashboard({ financeLocked: true })).map((c) => c.id);
      expect(ids).toEqual(['late-fee', 'income-session']);
      expect(moneyCards(dashboard()).map((c) => c.id)).toEqual(['late-fee', 'income-session', 'expenses-month', 'expenses-session', 'net-month']);
    });

    it('does not repeat Fee Collected as "received this month"', () => {
      expect(moneyCards(dashboard()).map((c) => c.id)).not.toContain('income-month');
    });

    const card = (id: string, over = {}) => moneyCards(dashboard(over)).find((c) => c.id === id)!;

    it('shows expenses in whole rupees with the salary part on its own line, and the exact paise in the tooltip', () => {
      expect([card('expenses-month').value, card('expenses-month').sub, card('expenses-month').note]).toEqual(['₹12,451', 'Of which salaries: ₹12,000', 'November 2026']);
      expect(cardTitle(card('expenses-month'))).toContain('Exact: ₹12,450.75.');
      expect([card('expenses-session').value, card('expenses-session').sub, card('expenses-session').note]).toEqual(['₹15,000', 'Of which salaries: ₹12,000', 'Academic Year 2026-27']);
    });

    it('says "No expenses recorded" when there are none, never "Not set up"', () => {
      const over = { expensesThisMonth: 0, expensesThisSession: 0, money: { salaryThisMonth: 0, salaryThisSession: 0, moneyInThisMonth: 0, netThisMonth: 0 } };
      for (const id of ['expenses-month', 'expenses-session']) expect([card(id, over).value, card(id, over).sub]).toEqual(['No expenses recorded', undefined]);
      expect(card('net-month', over).value).toBe('₹0');
    });

    it('says Unavailable, never 0, when the figures could not be read', () => {
      const over = { expensesSetUp: false, expensesThisMonth: null, expensesThisSession: null, money: null };
      for (const id of ['expenses-month', 'expenses-session', 'net-month']) expect([card(id, over).value, card(id, over).muted]).toEqual(['Unavailable', true]);
    });

    it('shows the net of the month with a loss signed in front, what it is made of, and a label saying what it includes', () => {
      const net = card('net-month');
      expect([net.value, net.sub, net.tone]).toEqual(['-₹9,801', '₹2,650 in, ₹12,451 out', 'danger']);
      expect(cardTitle(net)).toContain('Exact: -₹9,800.75.');
      expect(net.explain).toBe(NET_EXPLAINER);
      expect(NET_EXPLAINER).toMatch(/all years/);
      expect(NET_EXPLAINER).toMatch(/late fees/);
      expect(NET_EXPLAINER).toMatch(/other income/);
      const profit = { money: { salaryThisMonth: 0, salaryThisSession: 0, moneyInThisMonth: 20000, netThisMonth: 7549.25 } };
      expect([card('net-month', profit).value, card('net-month', profit).tone]).toEqual(['₹7,549', 'success']);
    });

    it('has a Late fee collected tile that links to the report, says Unavailable (never 0) when unread, and keeps a real zero', () => {
      const ok = card('late-fee');
      expect([ok.value, ok.muted ?? false, ok.link?.path]).toEqual(['₹150', false, '/fee-reports/late-fee']);
      const down = card('late-fee', { lateFeeCollectedThisMonth: null });
      expect([down.value, down.muted]).toEqual(['Unavailable', true]);
      expect(card('late-fee', { lateFeeCollectedThisMonth: 0 }).value).toBe('₹0');
    });

    it('names the session as "Academic Year 2026-27"', () => {
      const c = card('income-session');
      expect(c.value).toBe('₹2,700');
      expect(c.note).toContain('Academic Year 2026-27');
    });

    it('does not invent a session figure when there is no current academic year', () => {
      const over = { session: null, incomeThisSession: null, expensesThisSession: null };
      expect([card('income-session', over).value, card('income-session', over).muted]).toEqual(['Not set up yet', true]);
      expect(card('expenses-session', over).value).toBe('Not set up yet');
      expect(card('expenses-month', over).value).toBe('₹12,451');
    });
  });

  it('lists the employee groups in a fixed order', () => {
    expect(employeeLines(dashboard()).map((l) => `${l.label}:${l.count}`)).toEqual(['Teachers:2', 'Accountants:1', 'Admission staff:1', 'Drivers:1', 'Other staff:1']);
  });

  it('a school with no students and no staff is "empty"', () => {
    expect(isEmptyDashboard(dashboard())).toBe(false);
    expect(isEmptyDashboard(dashboard({ totalStudents: 0, employees: { total: 0, teachers: 0, accountants: 0, admissionStaff: 0, drivers: 0, other: 0 } }))).toBe(true);
  });

  describe('charts', () => {
    it('fees vs expenses leaves expenses out when they could not be read (no fake zero bars)', () => {
      const o = incomeExpenseOptions(dashboard({ expensesSetUp: false, expensesThisMonth: null, expensesThisSession: null, money: null }));
      expect((o.series as { name: string }[]).map((s) => s.name)).toEqual(['Fees received']);
      expect((o.series as { data: number[] }[])[0].data).toEqual([2500, 2700]);
    });

    it('draws both series, and only this month when there is no session', () => {
      const both = incomeExpenseOptions(dashboard());
      expect((both.series as { name: string }[]).map((s) => s.name)).toEqual(['Fees received', 'Expenses']);
      expect((both.series as { data: number[] }[])[1].data).toEqual([12450.75, 15000]);
      const noSession = incomeExpenseOptions(dashboard({ session: null, incomeThisSession: null }));
      expect((noSession.series as { data: number[] }[])[0].data).toEqual([2500]);
    });

    it('the axis is whole rupees with Indian grouping and the tooltip is the exact paise', () => {
      const o = incomeExpenseOptions(dashboard());
      const axis = (o.yaxis as { labels: { formatter: (v: number) => string } }).labels.formatter;
      const tip = (o.tooltip as { y: { formatter: (v: number) => string } }).y.formatter;
      expect(axis(250000)).toBe('₹2,50,000');
      expect(tip(12450.75)).toBe('₹12,450.75');
    });
  });
});
