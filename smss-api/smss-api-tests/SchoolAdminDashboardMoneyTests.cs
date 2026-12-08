using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;
using Kit = smss_api_tests.SchoolLedgerTests;

namespace smss_api_tests
{
    /// <summary>
    /// The School Admin dashboard's expense, salary and net figures, against the source tables, the transactions list and the finance reports.
    /// The [DbFact] tests need scripts 33 and 34. Who may call the endpoint at all is in SchoolAdminDashboardControllerTests (School Admin only).
    /// </summary>
    public class SchoolAdminDashboardMoneyTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private const string Emp = "GHS001EM001";
        private static readonly DateOnly Today = SchoolClock.Today();
        private static DateOnly D(int y, int m, int d) => new(y, m, d);

        private static SchoolAdminDashboardService Service(TaxDb db, ISchoolLedgerRepository? ledger = null)
        {
            var c = db.Ctx();
            return new(new SchoolAdminDashboardRepository(c), new SchoolDashboardRepository(c), NullLogger<SchoolAdminDashboardService>.Instance, ledger: ledger ?? new SchoolLedgerRepository(c));
        }

        private static async Task<SchoolAdminDashboardDto> Get(TaxDb db, DateOnly? today = null, long? year = null, string school = School)
        {
            var r = await Service(db).GetAsync(school, default, today, year);
            Assert.True(r.Status, r.Message);
            Assert.True(r.Data!.ExpensesSetUp);
            return r.Data;
        }

        private static long AddYear(TaxDb db, string name, string start, string end)
        {
            db.Exec($@"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id)
                       select school_id, '{name}', date '{start}', date '{end}', false, status_id from tb_academic_years where school_id = '{School}' and is_current");
            return db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id = '{School}' and year_name = '{name}'");
        }

        private static int _voucher;

        /// <summary>A salary payment on any past day (the payroll service only pays from today's point of view).</summary>
        private static void SalaryRow(TaxDb db, decimal amount, DateOnly day, bool voided = false)
        {
            var n = Interlocked.Increment(ref _voucher);
            var money = amount.ToString(System.Globalization.CultureInfo.InvariantCulture);
            if (db.Scalar<int>($"select count(*) from tb_employee_salaries where employee_id = '{Emp}'") == 0)
                db.Exec($"insert into tb_employee_salaries (school_id, employee_id, monthly_amount, effective_from, recorded_by) values ('{School}', '{Emp}', 1000, '2020-01-01', 121)");
            var tail = voided ? "'Voided', 121, now(), 'test'" : "'Active', null, null, null";
            db.Exec($@"insert into tb_salary_payments (school_id, employee_id, period_month, period_year, salary_id, salary_amount, amount, difference_note, payment_date, payment_mode, voucher_number, recorded_by, status, voided_by, voided_at, void_reason)
                       select '{School}', '{Emp}', {(n - 1) % 12 + 1}, {2000 + (n - 1) / 12}, salary_id, {money}, {money}, 'test', date '{day:yyyy-MM-dd}', 'Cash', 'SAL-D-{n}', 121, {tail}
                       from tb_employee_salaries where employee_id = '{Emp}' limit 1");
        }

        private static decimal Source(TaxDb db, string table, string date, DateOnly from, DateOnly to) =>
            db.Scalar<decimal>($"select coalesce(sum(amount), 0) from {table} where school_id = '{School}' and status = 'Active' and {date} between date '{from:yyyy-MM-dd}' and date '{to:yyyy-MM-dd}'");

        private static void AssertAgreesWithSource(TaxDb db, SchoolAdminDashboardDto d)
        {
            var from = d.Session!.StartDate > d.MonthStart ? d.Session.StartDate : d.MonthStart;
            var to = d.Session.EndDate < d.MonthEnd ? d.Session.EndDate : d.MonthEnd;
            decimal Salary(DateOnly f, DateOnly t) => Source(db, "tb_salary_payments", "payment_date", f, t);
            decimal Expense(DateOnly f, DateOnly t) => Source(db, "tb_school_expenses", "expense_date", f, t);
            var moneyIn = Source(db, "tb_fee_payments", "(payment_date at time zone 'Asia/Kolkata')::date", from, to) + Source(db, "tb_school_incomes", "income_date", from, to);

            Assert.Equal(Salary(from, to) + Expense(from, to), d.ExpensesThisMonth);
            Assert.Equal(Salary(from, to), d.Money!.SalaryThisMonth);
            Assert.Equal(Salary(d.Session.StartDate, d.Session.EndDate) + Expense(d.Session.StartDate, d.Session.EndDate), d.ExpensesThisSession);
            Assert.Equal(Salary(d.Session.StartDate, d.Session.EndDate), d.Money.SalaryThisSession);
            Assert.Equal(moneyIn, d.Money.MoneyInThisMonth);
            Assert.Equal(moneyIn - d.ExpensesThisMonth!.Value, d.Money.NetThisMonth);
        }

        [DbFact]
        public async Task The_tiles_agree_with_the_source_tables_the_transactions_list_and_the_finance_reports_to_the_paisa()
        {
            using var db = new TaxDb();
            await Kit.Mixed(db);                        // has a voided fee receipt, a voided expense and a voided income
            SalaryRow(db, 555.55m, Today, voided: true);
            var d = await Get(db);

            AssertAgreesWithSource(db, d);
            if (Today.Day > 3 && d.Session!.StartDate <= Today.AddDays(-3) && d.Session.EndDate >= Today)
                Assert.Equal((820.73m, 700.33m, 1629.01m, 808.28m), (d.ExpensesThisMonth, d.Money!.SalaryThisMonth, d.Money.MoneyInThisMonth, d.Money.NetThisMonth));

            var c = db.Ctx();
            var reports = new SchoolFinanceReportService(new SchoolLedgerRepository(c), new SchoolPayrollRepository(db.Ctx()),
                new SchoolLedgerService(new SchoolLedgerRepository(db.Ctx()), NullLogger<SchoolLedgerService>.Instance),
                new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance), NullLogger<SchoolFinanceReportService>.Instance);
            var report = (await reports.GetSummaryAsync(School, new FinanceReportQuery("academic", null, d.Session!.AcademicYearId), true, default)).Data!;
            Assert.Equal((report.Totals.TotalExpense, report.Totals.Salaries), (d.ExpensesThisSession, d.Money!.SalaryThisSession));
            var month = report.Months!.Single(m => m.Month == d.MonthStart);
            Assert.Equal((month.TotalExpense, month.Salaries, month.TotalIncome, month.Net),
                ((decimal?)d.ExpensesThisMonth!.Value, (decimal?)d.Money.SalaryThisMonth, d.Money.MoneyInThisMonth, (decimal?)d.Money.NetThisMonth));

            var to = d.MonthEnd < Today ? d.MonthEnd : Today;
            var list = (await new SchoolLedgerService(new SchoolLedgerRepository(db.Ctx()), NullLogger<SchoolLedgerService>.Instance)
                .GetTransactionsAsync(School, new LedgerQuery(d.MonthStart, to, null, null, null, null, null, false, 1, 100), default)).Data!;
            Assert.Equal((list.MoneyIn, list.MoneyOut, list.Net), (d.Money.MoneyInThisMonth, d.ExpensesThisMonth!.Value, d.Money.NetThisMonth));
        }

        [DbFact]
        public async Task The_month_and_the_session_stop_at_their_first_and_last_days_and_follow_the_viewed_year()
        {
            using var db = new TaxDb();
            var year = AddYear(db, "2023-24", "2023-04-01", "2024-03-31");
            var next = AddYear(db, "2024-25", "2024-04-01", "2025-03-31");
            async Task Expense(decimal amount, DateOnly day) => await Kit.Book(db, FinanceRules.Expense, amount, day);
            await Expense(1.01m, D(2023, 3, 31));      // the day before the year
            await Expense(2.02m, D(2023, 4, 1));       // its first day
            await Expense(4.04m, D(2023, 7, 31));      // the day before August
            await Expense(8.08m, D(2023, 8, 1));
            SalaryRow(db, 16.16m, D(2023, 8, 31));
            await Expense(32.32m, D(2023, 9, 1));      // the day after August
            SalaryRow(db, 64.64m, D(2024, 3, 31));     // the year's last day
            await Expense(128.28m, D(2024, 4, 1));     // next year

            var august = await Get(db, D(2023, 8, 15), year);
            Assert.Equal((D(2023, 8, 1), 24.24m, 16.16m), (august.MonthStart, august.ExpensesThisMonth, august.Money!.SalaryThisMonth));
            Assert.Equal((127.26m - 0m, 80.80m), (august.ExpensesThisSession, august.Money.SalaryThisSession));
            Assert.Equal(-24.24m, august.Money.NetThisMonth);
            AssertAgreesWithSource(db, august);

            // today is after the year: "this month" is its last month
            var past = await Get(db, D(2026, 12, 8), year);
            Assert.True(past.MonthClamped);
            Assert.Equal((D(2024, 3, 1), 64.64m, 64.64m), (past.MonthStart, past.ExpensesThisMonth, past.Money!.SalaryThisMonth));
            Assert.Equal(august.ExpensesThisSession, past.ExpensesThisSession);

            var following = await Get(db, D(2026, 12, 8), next);
            Assert.Equal((128.28m, 0m), (following.ExpensesThisSession, following.Money!.SalaryThisSession));
        }

        [DbFact]
        public async Task A_year_starting_mid_month_does_not_take_the_days_before_it()
        {
            using var db = new TaxDb();
            var year = AddYear(db, "2023-24", "2023-04-15", "2024-04-14");
            await Kit.Book(db, FinanceRules.Expense, 1.01m, D(2023, 4, 14));
            await Kit.Book(db, FinanceRules.Expense, 2.02m, D(2023, 4, 15));
            var d = await Get(db, D(2023, 4, 20), year);
            Assert.Equal((2.02m, 2.02m), (d.ExpensesThisMonth, d.ExpensesThisSession));
        }

        [DbFact]
        public async Task A_closed_year_still_shows_its_figures_and_an_empty_one_shows_zero_not_unavailable()
        {
            using var db = new TaxDb();
            var closed = AddYear(db, "2023-24", "2023-04-01", "2024-03-31");
            var empty = AddYear(db, "2022-23", "2022-04-01", "2023-03-31");
            await Kit.Book(db, FinanceRules.Expense, 10.10m, D(2024, 3, 5));
            db.Exec($"update tb_academic_years set closed_at = now() where academic_year_id = {closed}");

            var d = await Get(db, year: closed);
            Assert.True(d.Session!.IsClosed);
            Assert.Equal((10.10m, 10.10m), (d.ExpensesThisMonth, d.ExpensesThisSession));

            var nothing = await Get(db, year: empty);
            Assert.Equal((0m, 0m), (nothing.ExpensesThisMonth, nothing.ExpensesThisSession));
            Assert.Equal((0m, 0m, 0m, 0m), (nothing.Money!.SalaryThisMonth, nothing.Money.SalaryThisSession, nothing.Money.MoneyInThisMonth, nothing.Money.NetThisMonth));
        }

        [DbFact]
        public async Task One_school_never_sees_another_schools_money()
        {
            using var db = new TaxDb();
            await Kit.Mixed(db);
            var before = await Get(db);
            await Kit.Book(db, FinanceRules.Expense, 4444.44m, Today, school: OtherSchool);
            await Kit.Book(db, FinanceRules.Income, 5555.55m, Today, school: OtherSchool);

            var mine = await Get(db);
            Assert.Equal((before.ExpensesThisMonth, before.ExpensesThisSession, before.Money!.NetThisMonth), (mine.ExpensesThisMonth, mine.ExpensesThisSession, mine.Money!.NetThisMonth));

            var theirs = await Get(db, school: OtherSchool);
            Assert.Equal((4444.44m, 0m, 5555.55m, 1111.11m), (theirs.ExpensesThisMonth, theirs.Money!.SalaryThisMonth, theirs.Money.MoneyInThisMonth, theirs.Money.NetThisMonth));

            var foreign = await Service(db).GetAsync(OtherSchool, default, null, db.CurrentYear(School));
            Assert.Equal((404, null), (foreign.StatusCode, foreign.Data));
        }

        [DbFact]
        public async Task When_the_figures_cannot_be_read_they_are_absent_and_the_rest_of_the_dashboard_still_loads()
        {
            using var db = new TaxDb();
            var broken = Fake.Of<ISchoolLedgerRepository>(new() { ["GetTotalsAsync"] = (Func<object?[], object?>)(_ => throw new InvalidOperationException("boom")) });
            var r = await Service(db, broken).GetAsync(School, default);
            Assert.True(r.Status, r.Message);
            Assert.False(r.Data!.ExpensesSetUp);
            Assert.Equal((null, null, null), (r.Data.ExpensesThisMonth, r.Data.ExpensesThisSession, r.Data.Money));
        }

        [Fact]
        public void No_other_roles_dashboard_carries_expense_salary_or_net_figures()
        {
            var others = new[] { typeof(PrincipalDashboardDto), typeof(PrincipalDashboardStatsDto), typeof(TeacherDashboardDto), typeof(AccountantDashboardDto), typeof(AdmissionDashboardDto), typeof(StudentDashboardDto) };
            var found = others.SelectMany(t => t.GetProperties().Where(p => p.Name.Contains("Expense") || p.Name.Contains("Salary") || p.Name.StartsWith("Net") || p.Name == "Money")
                .Select(p => $"{t.Name}.{p.Name}")).ToList();
            Assert.Empty(found);
        }
    }
}
