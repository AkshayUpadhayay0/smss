import { dashboard } from './school-admin-dashboard.testing';
import { attendanceView, employeeLines, incomeExpenseOptions, inr, isEmptyDashboard, moneyCards, monthLabel, monthParam, paidDonutOptions, studentsAndFeesCards } from './school-admin-dashboard-format';

describe('school admin dashboard formatting', () => {
  it('formats rupees with Indian grouping, whole rupees without paise', () => {
    expect(inr(0)).toBe('₹0');
    expect(inr(2500)).toBe('₹2,500');
    expect(inr(1234567)).toBe('₹12,34,567');
    expect(inr(1234.5)).toBe('₹1,234.50');
  });

  it('names the month from the ISO date and gives the report its yyyy-MM', () => {
    expect(monthLabel('2026-11-01')).toBe('November 2026');
    expect(monthLabel('2027-01-01')).toBe('January 2027');
    expect(monthParam('2026-11-01')).toBe('2026-11');
  });

  describe('students & fees cards', () => {
    const cards = studentsAndFeesCards(dashboard());
    const byId = (id: string) => cards.find((c) => c.id === id)!;

    it('has the five cards in order with their figures', () => {
      expect(cards.map((c) => c.id)).toEqual(['total-students', 'paid', 'not-paid', 'collected', 'outstanding']);
      expect(byId('total-students').value).toBe('6');
      expect(byId('paid').value).toBe('2');
      expect(byId('not-paid').value).toBe('2');
      expect(byId('collected').value).toBe('₹2,500');
      expect(byId('outstanding').value).toBe('₹1,100');
    });

    it('only the not-paid card links, to the class-wise fee report filtered to the current month', () => {
      expect(cards.filter((c) => c.link).map((c) => c.id)).toEqual(['not-paid']);
      expect(byId('not-paid').link).toEqual({ path: '/fee-reports/class', query: { month: '2026-11' } });
    });

    it('says in a tooltip what each money card includes', () => {
      expect(byId('collected').hint).toContain('not voided');
      expect(byId('collected').hint).toContain('concession');
      expect(byId('paid').hint).toContain('discounted due counts as paid');
      expect(byId('outstanding').hint).toContain('due date is in this month');
    });
  });

  describe('money cards', () => {
    it('drops the expense and net cards, and keeps the fee ones, while Finance is locked', () => {
      const ids = moneyCards(dashboard({ financeLocked: true })).map((c) => c.id);
      expect(ids).toContain('income-month');
      for (const id of ['expenses-month', 'expenses-session', 'net-month']) expect(ids).not.toContain(id);
      expect(moneyCards(dashboard()).map((c) => c.id)).toContain('net-month');
    });

    const card = (id: string, over = {}) => moneyCards(dashboard(over)).find((c) => c.id === id)!;

    it('shows expenses with the salary part on its own line', () => {
      expect([card('expenses-month').value, card('expenses-month').sub, card('expenses-month').note]).toEqual(['₹12,450.75', 'Of which salaries: ₹12,000', 'November 2026']);
      expect([card('expenses-session').value, card('expenses-session').sub, card('expenses-session').note]).toEqual(['₹15,000', 'Of which salaries: ₹12,000', 'Academic Year 2026-27']);
      expect(card('income-month').hint).not.toContain('not set up');
      expect(card('income-month').hint).toContain('Net this month counts all money in');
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

    it('shows the net of the month, with a loss signed in front, and what it is made of', () => {
      expect([card('net-month').value, card('net-month').sub, card('net-month').tone]).toEqual(['-₹9,800.75', '₹2,650 in, ₹12,450.75 out', 'danger']);
      const profit = { money: { salaryThisMonth: 0, salaryThisSession: 0, moneyInThisMonth: 20000, netThisMonth: 7549.25 } };
      expect([card('net-month', profit).value, card('net-month', profit).tone]).toEqual(['₹7,549.25', 'success']);
    });

    it('has a Late fee collected tile of its own that links to the report, says Unavailable (never 0) when unread, and leaves Fees received alone', () => {
      const ok = moneyCards(dashboard()).find((c) => c.id === 'late-fee')!;
      expect([ok.value, ok.muted ?? false, ok.link?.path]).toEqual(['₹150', false, '/fee-reports/late-fee']);
      expect(moneyCards(dashboard()).find((c) => c.id === 'income-month')!.value).toBe('₹2,500');
      const down = moneyCards(dashboard({ lateFeeCollectedThisMonth: null })).find((c) => c.id === 'late-fee')!;
      expect([down.value, down.muted]).toEqual(['Unavailable', true]);
      expect(moneyCards(dashboard({ lateFeeCollectedThisMonth: 0 })).find((c) => c.id === 'late-fee')!.value).toBe('₹0');   // a real zero stays a zero
    });

    it('names the session as "Academic Year 2026-27"', () => {
      const c = moneyCards(dashboard()).find((x) => x.id === 'income-session')!;
      expect(c.value).toBe('₹2,700');
      expect(c.note).toContain('Academic Year 2026-27');
    });

    it('has no session expense figure without an academic year', () => {
      const over = { session: null, incomeThisSession: null, expensesThisSession: null };
      expect(card('expenses-session', over).value).toBe('Not set up yet');
      expect(card('expenses-month', over).value).toBe('₹12,450.75');
    });

    it('does not invent a session figure when there is no current academic year', () => {
      const c = moneyCards(dashboard({ session: null, incomeThisSession: null })).find((x) => x.id === 'income-session')!;
      expect(c.value).toBe('Not set up yet');
      expect(c.muted).toBe(true);
    });
  });

  it('attendance of a year that does not contain today is said so, not "not marked"', () => {
    expect(attendanceView(dashboard({ monthClamped: true, attendanceMarkedToday: 0, attendancePresentToday: 0 })).value).toBe('Not for this year');
  });

  it('attendance reads "X present out of Y" or "Not marked yet", never 0 of 0', () => {
    expect(attendanceView(dashboard())).toEqual({ marked: true, value: '2 present', note: 'out of 3 students marked today' });
    const none = attendanceView(dashboard({ attendanceMarkedToday: 0, attendancePresentToday: 0 }));
    expect(none.marked).toBe(false);
    expect(none.value).toBe('Not marked yet');
  });

  it('lists the employee groups in a fixed order', () => {
    expect(employeeLines(dashboard()).map((l) => `${l.label}:${l.count}`)).toEqual(['Teachers:2', 'Accountants:1', 'Admission staff:1', 'Drivers:1', 'Other staff:1']);
  });

  it('a school with no students and no staff is "empty"', () => {
    expect(isEmptyDashboard(dashboard())).toBe(false);
    expect(isEmptyDashboard(dashboard({ totalStudents: 0, employees: { total: 0, teachers: 0, accountants: 0, admissionStaff: 0, drivers: 0, other: 0 } }))).toBe(true);
  });

  describe('charts', () => {
    it('the donut is paid vs not paid', () => {
      const o = paidDonutOptions(dashboard());
      expect(o.series).toEqual([2, 2]);
      expect(o.labels).toEqual(['Paid', 'Not paid']);
    });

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
  });
});
