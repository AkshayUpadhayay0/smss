using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;
using Kit = smss_api_tests.SchoolLedgerTests;

namespace smss_api_tests
{
    /// <summary>School finance stage 5: the summary (financial and academic year), the salary register and the dashboard figures. The [DbFact] tests need scripts 33 and 34.</summary>
    public class SchoolFinanceReportTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private const long Admin = 121;
        private const string Emp = "GHS001EM001", Emp2 = "GHS001EM005";
        private static readonly DateOnly Today = SchoolClock.Today();
        private static DateOnly Day(int back) => Today.AddDays(-back);
        private static readonly DateOnly LastMonthEnd = new DateOnly(Today.Year, Today.Month, 1).AddDays(-1);
        private static int FyOf(DateOnly d) => d.Month >= 4 ? d.Year : d.Year - 1;

        private static SchoolFinanceReportService Reports(TaxDb db)
        {
            var ledger = new SchoolLedgerService(new SchoolLedgerRepository(db.Ctx()), NullLogger<SchoolLedgerService>.Instance);
            var payroll = new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance);
            return new(new SchoolLedgerRepository(db.Ctx()), new SchoolPayrollRepository(db.Ctx()), ledger, payroll, NullLogger<SchoolFinanceReportService>.Instance);
        }

        private static async Task<FinanceSummaryDto> Summary(TaxDb db, int? year = null, bool detailed = true, string school = School, long? academicYearId = null)
        {
            var q = academicYearId == null ? new FinanceReportQuery(null, year ?? FyOf(Day(3)), null) : new FinanceReportQuery("academic", null, academicYearId);
            var r = await Reports(db).GetSummaryAsync(school, q, detailed, default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        private static async Task<SalaryRegisterDto> Register(TaxDb db, int year, string school = School)
        {
            var r = await Reports(db).GetSalaryRegisterAsync(school, new FinanceReportQuery("financial", year, null), default);
            Assert.True(r.Status, r.Message);
            return r.Data!;
        }

        private static decimal Source(TaxDb db, string column, string table, string date, DateOnly from, DateOnly to) =>
            db.Scalar<decimal>($"select coalesce(sum({column}), 0) from {table} where school_id = '{School}' and status = 'Active' and {date} between date '{from:yyyy-MM-dd}' and date '{to:yyyy-MM-dd}'");

        private static void AssertAgrees(TaxDb db, FinanceSummaryDto d)
        {
            decimal Fee(string column) => Source(db, column, "tb_fee_payments", "(payment_date at time zone 'Asia/Kolkata')::date", d.From, d.To);
            var t = d.Totals;
            Assert.Equal(Fee("fee_amount"), t.Fees);
            Assert.Equal(Fee("late_fee_amount"), t.LateFees);
            Assert.Equal(Fee("tax_amount"), t.FeeTax);
            Assert.Equal(Source(db, "amount", "tb_school_incomes", "income_date", d.From, d.To), t.OtherIncome);
            Assert.Equal(Source(db, "amount", "tb_salary_payments", "payment_date", d.From, d.To), t.Salaries);
            Assert.Equal(Source(db, "amount", "tb_school_expenses", "expense_date", d.From, d.To), t.Expenses);
            Assert.Equal(t.Fees + t.LateFees + t.FeeTax + t.OtherIncome, t.TotalIncome);
            Assert.Equal(t.Salaries + t.Expenses, t.TotalExpense);
            Assert.Equal(t.TotalIncome - t.TotalExpense, t.Net);
            if (!d.Detailed) return;
            // the months and the categories add up to the same totals
            Assert.Equal(t.TotalIncome, d.Months!.Sum(m => m.TotalIncome));
            Assert.Equal(t.TotalExpense, d.Months!.Sum(m => m.TotalExpense));
            Assert.Equal(t.Salaries, d.Months!.Sum(m => m.Salaries));
            Assert.Equal(t.Net, d.Months!.Sum(m => m.Net));
            Assert.Equal(t.TotalIncome, d.Categories!.Where(c => c.Direction == "IN").Sum(c => c.Amount));
            Assert.Equal(t.TotalExpense, d.Categories!.Where(c => c.Direction == "OUT").Sum(c => c.Amount));
        }

        private static long AddYear(TaxDb db, string school, string name, string start, string end)
        {
            db.Exec($@"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id)
                       select school_id, '{name}', date '{start}', date '{end}', false, status_id from tb_academic_years where school_id = '{school}' and is_current");
            return db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id = '{school}' and year_name = '{name}'");
        }

        [DbFact]
        public async Task The_summary_agrees_with_the_source_tables_and_the_transactions_list_to_the_paisa()
        {
            using var db = new TaxDb();
            await Kit.Mixed(db);
            var d = await Summary(db);
            AssertAgrees(db, d);
            Assert.True(d.HasData);
            if (FyOf(Day(3)) == FyOf(Today))
                Assert.Equal((1500.35m, 50.05m, 18.01m, 60.60m, 700.33m, 120.40m, 808.28m),
                    (d.Totals.Fees, d.Totals.LateFees, d.Totals.FeeTax, d.Totals.OtherIncome, d.Totals.Salaries, d.Totals.Expenses, d.Totals.Net));

            var list = (await new SchoolLedgerService(new SchoolLedgerRepository(db.Ctx()), NullLogger<SchoolLedgerService>.Instance)
                .GetTransactionsAsync(School, new LedgerQuery(d.From, d.To < Today ? d.To : Today, null, null, null, null, null, false, 1, 100), default)).Data!;
            Assert.Equal((list.MoneyIn, list.MoneyOut), (d.Totals.TotalIncome, d.Totals.TotalExpense));
            Assert.Contains(d.Categories!, c => c.SourceType == "SALARY" && c.CategoryName == "Salary" && c.Amount == d.Totals.Salaries);
            Assert.Contains(d.Categories!, c => c.SourceType == "FEE_TAX" && c.Direction == "IN");
        }

        [DbFact]
        public async Task Financial_year_runs_April_to_March_and_academic_year_follows_its_own_dates()
        {
            using var db = new TaxDb();
            var year = AddYear(db, School, "2023-24", "2023-06-01", "2024-05-31");
            Kit.Fee(db, new DateOnly(2023, 3, 31), 1.01m);
            Kit.Fee(db, new DateOnly(2023, 4, 1), 2.02m);
            Kit.Fee(db, new DateOnly(2023, 5, 31), 4.04m);
            Kit.Fee(db, new DateOnly(2023, 6, 1), 8.08m);
            Kit.Fee(db, new DateOnly(2024, 3, 31), 16.16m);
            Kit.Fee(db, new DateOnly(2024, 5, 31), 32.32m);
            Kit.Fee(db, new DateOnly(2024, 6, 1), 64.64m);

            var fy = await Summary(db, 2023);
            Assert.Equal(("financial", "FY 2023-24", new DateOnly(2023, 4, 1), new DateOnly(2024, 3, 31)), (fy.View, fy.Label, fy.From, fy.To));
            Assert.Equal(2.02m + 4.04m + 8.08m + 16.16m, fy.Totals.Fees);
            Assert.Equal(12, fy.Months!.Count);
            Assert.Equal((new DateOnly(2023, 4, 1), 2.02m), (fy.Months[0].Month, fy.Months[0].Fees));
            AssertAgrees(db, fy);

            var academic = await Summary(db, academicYearId: year);
            Assert.Equal(("academic", "2023-24", year, new DateOnly(2023, 6, 1), new DateOnly(2024, 5, 31)), (academic.View, academic.Label, academic.AcademicYearId!.Value, academic.From, academic.To));
            Assert.Equal(8.08m + 16.16m + 32.32m, academic.Totals.Fees);
            AssertAgrees(db, academic);

            // no id = the school's current year; no year = the financial year of today
            var current = (await Reports(db).GetSummaryAsync(School, new FinanceReportQuery("Academic", null, null), true, default)).Data!;
            Assert.Equal(db.CurrentYear(School), current.AcademicYearId);
            var now = (await Reports(db).GetSummaryAsync(School, new FinanceReportQuery(null, null, null), true, default)).Data!;
            Assert.Equal(new DateOnly(FyOf(Today), 4, 1), now.From);
        }

        [DbFact]
        public async Task An_empty_year_is_empty_and_bad_or_foreign_years_are_refused()
        {
            using var db = new TaxDb();
            await Kit.Mixed(db);
            var empty = AddYear(db, School, "2012-13", "2012-04-01", "2013-03-31");

            foreach (var d in new[] { await Summary(db, 2010), await Summary(db, academicYearId: empty) })
            {
                Assert.False(d.HasData);
                Assert.Equal((0m, 0m, 0m, 0), (d.Totals.TotalIncome, d.Totals.TotalExpense, d.Totals.Net, d.VoidedLaterCount));
                Assert.Equal(12, d.Months!.Count);                       // a past year: every month, each zero
                Assert.All(d.Months, m => Assert.Equal(0m, m.TotalIncome + m.TotalExpense));
                Assert.Empty(d.Categories!);
            }
            var future = await Summary(db, FyOf(Today) + 1);
            Assert.False(future.HasData);
            Assert.Empty(future.Months!);
            var register = await Register(db, 2010);
            Assert.Equal((0, 0m), (register.Rows.Count, register.TotalAmount));

            var theirYear = db.CurrentYear(OtherSchool);
            Task<ApiResponse<FinanceSummaryDto>> Ask(FinanceReportQuery q) => Reports(db).GetSummaryAsync(School, q, true, default);
            Assert.Equal(404, (await Ask(new("academic", null, theirYear))).StatusCode);
            Assert.Equal(404, (await Ask(new("academic", null, 999999))).StatusCode);
            Assert.Equal(404, (await Reports(db).GetSalaryRegisterAsync(School, new("academic", null, theirYear), default)).StatusCode);
            Assert.Equal(400, (await Ask(new("calendar", null, null))).StatusCode);
            Assert.Equal(400, (await Ask(new("financial", 1999, null))).StatusCode);
            db.Exec($"update tb_academic_years set is_current = false where school_id = '{School}'");
            Assert.Equal(404, (await Ask(new("academic", null, null))).StatusCode);
        }

        [DbFact]
        public async Task Another_school_sees_none_of_it()
        {
            using var db = new TaxDb();
            await Kit.Mixed(db);
            await Kit.Book(db, FinanceRules.Expense, 5, Today, school: OtherSchool);
            var theirs = await Summary(db, FyOf(Today), school: OtherSchool);
            var seeded = db.Scalar<decimal>($"select coalesce(sum(fee_amount), 0) from tb_fee_payments where school_id = '{OtherSchool}' and status = 'Active' and (payment_date at time zone 'Asia/Kolkata')::date between date '{theirs.From:yyyy-MM-dd}' and date '{theirs.To:yyyy-MM-dd}'");
            Assert.Equal((seeded, 0m, 0m, 5m), (theirs.Totals.Fees, theirs.Totals.Salaries, theirs.Totals.OtherIncome, theirs.Totals.Expenses));
            Assert.Empty((await Register(db, FyOf(Day(2)), OtherSchool)).Rows);
        }

        [DbFact]
        public async Task Entries_voided_in_a_later_month_are_announced_and_counted_once()
        {
            using var db = new TaxDb();
            var fy = FyOf(LastMonthEnd);
            Kit.Fee(db, LastMonthEnd, 100, late: 5, tax: 3, voided: true);          // voided now(): a later month; three lines, ONE entry
            var old = await Kit.Book(db, FinanceRules.Expense, 40, LastMonthEnd);
            Assert.Equal(1, (await Summary(db, fy)).VoidedLaterCount);
            await Kit.VoidEntry(db, FinanceRules.Expense, old.EntryId);
            await Kit.VoidEntry(db, FinanceRules.Expense, (await Kit.Book(db, FinanceRules.Expense, 9, Today)).EntryId);   // same month: not announced

            var d = await Summary(db, fy);
            Assert.Equal(2, d.VoidedLaterCount);
            Assert.Equal(new[] { new DateOnly(LastMonthEnd.Year, LastMonthEnd.Month, 1) }, d.VoidedLaterMonths);
            Assert.Equal(0m, d.Totals.Expenses + d.Totals.Fees);
            Assert.Equal(2, (await Summary(db, fy, detailed: false)).VoidedLaterCount);   // the Principal is told too
            Assert.Equal(0, (await Register(db, fy)).VoidedLaterCount);                    // none of them is a salary
        }

        [DbFact]
        public async Task The_salary_register_lists_the_paid_salaries_of_the_year_and_never_the_voided_ones()
        {
            using var db = new TaxDb();
            var first = await Kit.Salary(db, 700.33m, Day(2), employee: Emp);
            var second = await Kit.Salary(db, 411.11m, Day(1), "UPI", Emp2);
            var fy = FyOf(Day(2));
            if (FyOf(Day(1)) != fy) return;   // the two days straddle 31 March
            var d = await Register(db, fy);
            Assert.Equal(new[] { first.VoucherNumber, second.VoucherNumber }, d.Rows.Select(r => r.VoucherNumber));
            Assert.Equal(1111.44m, d.TotalAmount);
            Assert.Equal(Source(db, "amount", "tb_salary_payments", "payment_date", d.From, d.To), d.TotalAmount);
            Assert.Equal((Emp, 700.33m, 700.33m, "Cash"), (d.Rows[0].EmployeeId, d.Rows[0].Amount, d.Rows[0].SalaryAmount, d.Rows[0].PaymentMode));
            Assert.False(string.IsNullOrWhiteSpace(d.Rows[0].EmployeeName));
            Assert.Equal((await Summary(db, fy)).Totals.Salaries, d.TotalAmount);

            Assert.True((await new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance)
                .VoidAsync(School, first.SalaryPaymentId, new FinanceVoidRequest { Reason = "wrong" }, Admin, true, default)).Status);
            var after = await Register(db, fy);
            Assert.Equal((1, 411.11m), (after.Rows.Count, after.TotalAmount));
        }

        [DbFact]
        public async Task A_principal_sees_no_salary_total_until_the_period_has_three_payments_in_either_year_view()
        {
            using var db = new TaxDb();
            var day = Day(2);
            var fy = FyOf(day);
            var academic = db.CurrentYear(School);
            var span = await Summary(db, academicYearId: academic);
            Assert.True(span.From <= day && day <= span.To, "the seeded current academic year must hold the test day");
            await Kit.Book(db, FinanceRules.Expense, 120.40m, day);
            var controller = new SchoolFinanceReportsController(Reports(db), Fake.Of<IVehicleEarningsService>())
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext
                    {
                        User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "121"), new Claim("school_id", School), new Claim(ClaimTypes.Role, "Principal") }, "test"))
                    }
                }
            };
            // through the controller, so the role decides, and the whole answer is searched
            async Task<(FinanceSummaryDto Data, string Json)> Ask(string view, int? year, long? academicYearId)
            {
                var answer = Assert.IsType<ObjectResult>(await controller.GetSummary(view, year, academicYearId, default));
                var response = Assert.IsType<ApiResponse<FinanceSummaryDto>>(answer.Value);
                return (response.Data!, JsonSerializer.Serialize(response, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
            }
            async Task Check(int payments, decimal? salaries)
            {
                foreach (var (d, json) in new[] { await Ask("financial", fy, null), await Ask("academic", null, academic) })
                {
                    Assert.False(d.Detailed);
                    Assert.Null(d.Months);
                    Assert.Null(d.Categories);
                    Assert.Equal(120.40m, d.Totals.Expenses);
                    Assert.Equal(salaries, d.Totals.Salaries);
                    Assert.Equal(salaries + 120.40m, d.Totals.TotalExpense);
                    Assert.Equal(d.Totals.TotalIncome - d.Totals.TotalExpense, d.Totals.Net);
                    foreach (var secret in new[] { "70033", "41111", "30000", "SAL-", Emp, Emp2 }) Assert.DoesNotContain(secret, json);
                    if (salaries == null) Assert.DoesNotContain("111144", json);   // two payments: not even their sum
                }
                // the people who run payroll always get the figure
                Assert.Equal(db.Scalar<decimal>($"select coalesce(sum(amount), 0) from tb_salary_payments where school_id = '{School}' and status = 'Active'"), (await Summary(db, fy)).Totals.Salaries);
                Assert.Equal(payments, db.Scalar<long>($"select count(*) from tb_salary_payments where school_id = '{School}' and status = 'Active'"));
            }

            await Check(0, null);
            await Kit.Salary(db, 70033.07m, day, employee: Emp);
            await Check(1, null);
            await Kit.Salary(db, 41111.13m, day, employee: Emp2);
            await Check(2, null);
            var third = db.Scalar<string>($"select min(employee_id) from tb_employees where school_id = '{School}' and employee_id not in ('{Emp}', '{Emp2}')");
            var last = await Kit.Salary(db, 30000.30m, day, employee: third);
            await Check(3, 141144.50m);

            // a voided payment does not count towards the three
            Assert.True((await new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance)
                .VoidAsync(School, last.SalaryPaymentId, new FinanceVoidRequest { Reason = "wrong" }, Admin, true, default)).Status);
            await Check(2, null);
        }

        [DbFact]
        public async Task The_dashboard_figures_match_the_ledger_the_cash_book_and_payroll()
        {
            using var db = new TaxDb();
            Kit.Fee(db, Today, 500, late: 10, tax: 5);
            Kit.Fee(db, Today, 99, voided: true);
            await Kit.Book(db, FinanceRules.Expense, 120, Today);
            async Task<FinanceDashboardDto> Dashboard(string school = School) => (await Reports(db).GetDashboardAsync(school, Admin, true, default)).Data!;

            var d = await Dashboard();
            Assert.Empty(d.PartsUnavailable);
            Assert.Equal((515m, 120m), (d.TodayIn, d.TodayOut));
            Assert.Equal(d.MonthIn - d.MonthOut, d.MonthNet);
            Assert.Null(d.CashInHand);   // no opening balance: unknown, never 0

            var payroll = (await new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance).GetMonthAsync(School, Today.Month, Today.Year, Admin, true, default)).Data!;
            Assert.Equal((payroll.UnpaidCount, payroll.UnpaidAmount, payroll.SalaryNotSetCount), (d.UnpaidSalaryCount, d.UnpaidSalaryAmount, d.SalaryNotSetCount));

            Assert.True((await new SchoolLedgerService(new SchoolLedgerRepository(db.Ctx()), NullLogger<SchoolLedgerService>.Instance)
                .SaveSettingsAsync(School, new FinanceSettingsRequest { OpeningCash = 1000, OpeningDate = Today }, Admin, default)).Status);
            Assert.Equal(1395m, (await Dashboard()).CashInHand);

            var theirs = await Dashboard(OtherSchool);
            Assert.Null(theirs.CashInHand);
            Assert.NotEqual(515m, theirs.TodayIn);

            // a part that fails is named, and the others still answer
            db.Exec("alter table tb_school_finance_settings rename to tb_zz_gone");
            var broken = await Dashboard();
            Assert.Equal(new[] { "cash" }, broken.PartsUnavailable);
            Assert.Equal(515m, broken.TodayIn);
            Assert.Null(broken.CashInHand);
        }

        [Fact]
        public async Task Who_gets_through()
        {
            var actions = typeof(SchoolFinanceReportsController).GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly);
            Assert.Equal(5, actions.Length);
            foreach (var action in actions)
                foreach (var role in new[] { "School Admin", "Accountant", "Principal", "Teacher", "Student", "Guardian", "Admission Staff", "Store Keeper", "Super Admin", "Driver" })
                {
                    var allowed = role is "School Admin" or "Accountant" || (role == "Principal" && action.Name == nameof(SchoolFinanceReportsController.GetSummary));
                    var outcome = await EndpointRoleMatrixTests.TryAsync(typeof(SchoolFinanceReportsController), action, role);
                    Assert.True(allowed ? outcome == "REACHES" : outcome == "403", $"{action.Name} as {role}: {outcome}");
                }
        }
    }
}
