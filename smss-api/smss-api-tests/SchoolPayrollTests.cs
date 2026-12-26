using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.service;
using System.Security.Claims;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// School finance stages 1 and 2 (Docs/school-finance-design.md): salary revisions, the employee form's write-only salary fields, and payroll.
    /// The [DbFact] tests need a template with script 33 (Docs/smss-fin-s1-salary-payroll-RUN-ME.sql).
    /// User 120 of school GHS is the login of employee GHS001EM005: it stands in for "an Accountant who is also an employee".
    /// </summary>
    public class SchoolPayrollTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private const long Admin = 121, Accountant = 120;
        private const string OwnEmployee = "GHS001EM005", Emp = "GHS001EM001", Emp2 = "GHS001EM002", Emp3 = "GHS001EM003";

        private static readonly DateOnly Today = SchoolClock.Today();
        private static readonly DateOnly ThisMonth = new(Today.Year, Today.Month, 1);

        private static EmployeeSalaryService Salaries(TaxDb db) => new(new SchoolPayrollRepository(db.Ctx()), NullLogger<EmployeeSalaryService>.Instance);
        private static PayrollService Payroll(TaxDb db) => new(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance);
        private static EmployeeService Employees(TaxDb db) => new(new EmployeeRepository(db.Ctx()), null!, null!, NullLogger<EmployeeService>.Instance);

        /// <summary>Every employee used here joined long ago, is working, and has no salary.</summary>
        private static TaxDb World()
        {
            var db = new TaxDb();
            db.Exec($@"update tb_employees set date_of_joining = date '2020-01-01', date_of_leaving = null,
                       status_id = (select sid from lut_status where sname='Active' and stype='general status'),
                       employment_status_id = (select employment_status_id from lut_employment_status where status_code='ACTIVE') where school_id = '{School}'");
            return db;
        }

        private static async Task SetSalary(TaxDb db, string employee, decimal amount, DateOnly from, string school = School)
        {
            var r = await Salaries(db).AddRevisionAsync(school, employee, new SalaryRevisionRequest { MonthlyAmount = amount, EffectiveFrom = from }, Admin, default);
            Assert.True(r.Status, r.Message);
        }

        private static PaySalaryRequest Req(string employee, decimal amount, DateOnly? month = null, string mode = "Cash", string? note = null) => new()
        {
            EmployeeId = employee, Month = (month ?? ThisMonth).Month, Year = (month ?? ThisMonth).Year, Amount = amount, PaymentDate = Today, PaymentMode = mode, DifferenceNote = note
        };

        private static async Task<PayrollRowDto> Row(TaxDb db, string employee, DateOnly? month = null, long user = Admin, bool admin = true)
        {
            var m = month ?? ThisMonth;
            var r = await Payroll(db).GetMonthAsync(School, m.Month, m.Year, user, admin, default);
            Assert.True(r.Status, r.Message);
            return r.Data!.Rows.Single(x => x.EmployeeId == employee);
        }

        // ---------------------------------------------------------------- pure
        [Theory]
        [InlineData(0, false)]
        [InlineData(-1, false)]
        [InlineData(10.005, false)]
        [InlineData(100000000, false)]
        [InlineData(0.01, true)]
        [InlineData(45000.50, true)]
        public void A_salary_must_be_positive_with_two_decimals(double amount, bool ok) => Assert.Equal(ok, SalaryRules.CheckAmount((decimal)amount) == null);

        // ---------------------------------------------------------------- revisions
        [DbFact]
        public async Task A_revision_is_added_never_edited_and_the_salary_of_a_date_is_the_latest_effective_one()
        {
            using var db = World();
            Assert.Null((await Salaries(db).GetAsync(School, Emp, default)).Data!.Current);   // not set, never 0

            await SetSalary(db, Emp, 20000, new DateOnly(2020, 1, 1));
            await SetSalary(db, Emp, 25000, Today.AddDays(-10));
            await SetSalary(db, Emp, 30000, Today.AddDays(40));
            var d = (await Salaries(db).GetAsync(School, Emp, default)).Data!;
            Assert.Equal(25000, d.Current!.MonthlyAmount);
            Assert.Equal(30000, d.Upcoming!.MonthlyAmount);
            Assert.Equal(3, d.History.Count);

            var same = await Salaries(db).AddRevisionAsync(School, Emp, new SalaryRevisionRequest { MonthlyAmount = 1, EffectiveFrom = Today.AddDays(-10) }, Admin, default);
            Assert.Equal(409, same.StatusCode);
            var early = await Salaries(db).AddRevisionAsync(School, Emp, new SalaryRevisionRequest { MonthlyAmount = 1, EffectiveFrom = new DateOnly(2019, 12, 31) }, Admin, default);
            Assert.Equal(400, early.StatusCode);

            var noReason = await Salaries(db).VoidRevisionAsync(School, d.Current.SalaryId, new FinanceVoidRequest { Reason = "  " }, Admin, default);
            Assert.Equal(400, noReason.StatusCode);
            var voided = await Salaries(db).VoidRevisionAsync(School, d.Current.SalaryId, new FinanceVoidRequest { Reason = "typed wrong" }, Admin, default);
            Assert.Equal(20000, voided.Data!.Current!.MonthlyAmount);
            Assert.Equal("typed wrong", voided.Data.History.Single(h => h.Status == "Voided").VoidReason);
            Assert.Equal(404, (await Salaries(db).VoidRevisionAsync(School, d.Current.SalaryId, new FinanceVoidRequest { Reason = "again" }, Admin, default)).StatusCode);
        }

        // ---------------------------------------------------------------- the employee form
        private static int _mobiles;
        /// <summary>A number of its own for every form: one school can't have two employees with the same mobile.</summary>
        private static string NewMobile() => "61" + Interlocked.Increment(ref _mobiles).ToString("D8");

        private static EmployeeRequest Form(TaxDb db, decimal? salary, DateOnly? from = null) => new()
        {
            DesignationId = db.Scalar<long>($"select designation_id from tb_employees where employee_id='{Emp}'"),
            DepartmentId = db.Scalar<long>($"select department_id from tb_employees where employee_id='{Emp}'"),
            EmployeeType = "Teaching", FirstName = "Fin", LastName = "Test", DateOfBirth = new DateOnly(1990, 1, 1), MobileNumber = NewMobile(), Address = "Road 1",
            DateOfJoining = new DateOnly(2024, 6, 15), MonthlySalary = salary, SalaryEffectiveFrom = from
        };

        [DbFact]
        public async Task The_employee_form_saves_an_optional_salary_from_the_joining_date_in_the_same_transaction()
        {
            using var db = World();
            var without = await Employees(db).CreateAsync(School, Form(db, null), default, Admin);
            Assert.True(without.Status, without.Message);
            Assert.Equal(0, db.Scalar<long>($"select count(*) from tb_employee_salaries where employee_id='{without.Data!.EmployeeId}'"));

            var with = await Employees(db).CreateAsync(School, Form(db, 41000), default, Admin);
            Assert.True(with.Status, with.Message);
            var id = with.Data!.EmployeeId;
            Assert.Equal("2024-06-15", db.Scalar<string>($"select effective_from::text from tb_employee_salaries where employee_id='{id}'"));

            var before = db.Scalar<long>("select count(*) from tb_employees");
            Assert.Equal(400, (await Employees(db).CreateAsync(School, Form(db, 41000, new DateOnly(2024, 1, 1)), default, Admin)).StatusCode);
            Assert.False((await Employees(db).CreateAsync(School, Form(db, 41000), default, 999999999)).Status);   // the salary row can't be written: the employee must not be either
            Assert.Equal(before, db.Scalar<long>("select count(*) from tb_employees"));

            // update: left out or unchanged = no new revision; changed = a new one effective today
            Assert.True((await Employees(db).UpdateAsync(School, id, Form(db, null), default, Admin)).Status);
            Assert.True((await Employees(db).UpdateAsync(School, id, Form(db, 41000), default, Admin)).Status);
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_employee_salaries where employee_id='{id}'"));
            Assert.True((await Employees(db).UpdateAsync(School, id, Form(db, 45000), default, Admin)).Status);
            Assert.Equal(2, db.Scalar<long>($"select count(*) from tb_employee_salaries where employee_id='{id}'"));
            Assert.Equal(409, (await Employees(db).UpdateAsync(School, id, Form(db, 46000, Today), default, Admin)).StatusCode);

            // the joining date can't move past a salary
            var later = Form(db, null);
            later.DateOfJoining = new DateOnly(2024, 7, 1);
            later.FirstName = "Renamed";
            Assert.Equal(409, (await Employees(db).UpdateAsync(School, id, later, default, Admin)).StatusCode);
            Assert.Equal("Fin", db.Scalar<string>($"select first_name from tb_employees where employee_id='{id}'"));
        }

        // ---------------------------------------------------------------- payroll
        [DbFact]
        public async Task Salary_not_set_is_flagged_and_cannot_be_paid()
        {
            using var db = World();
            var row = await Row(db, Emp);
            Assert.Equal("NotSet", row.Status);
            Assert.Null(row.SalaryAmount);
            Assert.False(row.CanPay);
            var r = await Payroll(db).PayAsync(School, Req(Emp, 1000), Admin, true, default);
            Assert.Equal(409, r.StatusCode);
            Assert.Equal(PayrollService.NotSetMessage, r.Message);
        }

        [DbFact]
        public async Task Paying_locks_the_amount_blocks_a_second_payment_and_a_void_frees_the_month()
        {
            using var db = World();
            await SetSalary(db, Emp, 20000, new DateOnly(2020, 1, 1));

            Assert.Equal(400, (await Payroll(db).PayAsync(School, Req(Emp, 18000), Accountant, false, default)).StatusCode);   // different amount, no note
            var paid = await Payroll(db).PayAsync(School, Req(Emp, 18000, note: "2 days unpaid", mode: "upi"), Accountant, false, default);
            Assert.True(paid.Status, paid.Message);
            Assert.Equal($"SAL-{Today.Year}-0001", paid.Data!.VoucherNumber);
            Assert.Equal("UPI", paid.Data.PaymentMode);
            Assert.Equal(20000, paid.Data.SalaryAmount);

            var twice = await Payroll(db).PayAsync(School, Req(Emp, 20000), Admin, true, default);
            Assert.Equal(409, twice.StatusCode);
            Assert.Equal(PayrollService.AlreadyPaidMessage, twice.Message);

            // a later revision never rewrites the payment
            await SetSalary(db, Emp, 99000, ThisMonth);
            Assert.Equal(18000, (await Row(db, Emp)).Payment!.Amount);
            Assert.Equal(20000, (await Row(db, Emp)).Payment!.SalaryAmount);

            Assert.Equal(400, (await Payroll(db).VoidAsync(School, paid.Data.SalaryPaymentId, new FinanceVoidRequest(), Admin, true, default)).StatusCode);
            var v = await Payroll(db).VoidAsync(School, paid.Data.SalaryPaymentId, new FinanceVoidRequest { Reason = "wrong amount" }, Accountant, false, default);
            Assert.True(v.Status, v.Message);   // dated this month: the Accountant may
            Assert.Equal(404, (await Payroll(db).VoidAsync(School, paid.Data.SalaryPaymentId, new FinanceVoidRequest { Reason = "x" }, Admin, true, default)).StatusCode);

            var again = await Payroll(db).PayAsync(School, Req(Emp, 99000), Admin, true, default);
            Assert.True(again.Status, again.Message);
            Assert.Equal($"SAL-{Today.Year}-0002", again.Data!.VoucherNumber);   // a voided number is never reused
            Assert.Single((await Row(db, Emp)).VoidedPayments);
        }

        [DbFact]
        public async Task Payments_made_at_the_same_moment_record_exactly_one()
        {
            using var db = World();
            await SetSalary(db, Emp, 20000, new DateOnly(2020, 1, 1));
            var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Task.Run(() => Payroll(db).PayAsync(School, Req(Emp, 20000), Admin, true, default))));
            Assert.Equal(1, results.Count(r => r.Status));
            Assert.All(results.Where(r => !r.Status), r => Assert.Equal(409, r.StatusCode));
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_salary_payments where employee_id='{Emp}'"));
        }

        [DbFact]
        public async Task The_database_itself_refuses_a_second_active_payment_and_a_difference_without_a_note()
        {
            using var db = World();
            await SetSalary(db, Emp, 20000, new DateOnly(2020, 1, 1));
            Assert.True((await Payroll(db).PayAsync(School, Req(Emp, 20000), Admin, true, default)).Status);
            const string copy = "insert into tb_salary_payments (school_id, employee_id, period_month, period_year, salary_id, salary_amount, amount, payment_date, payment_mode, voucher_number, recorded_by) select school_id, employee_id, period_month, period_year, salary_id, salary_amount, {0}, payment_date, payment_mode, 'X-1', recorded_by from tb_salary_payments limit 1";
            Assert.Contains("uq_tb_salary_payments_one_active_per_month", Assert.Throws<Npgsql.PostgresException>(() => db.Exec(string.Format(copy, "amount"))).ConstraintName);
            Assert.Equal("chk_tb_salary_payments_difference", Assert.Throws<Npgsql.PostgresException>(() => db.Exec(string.Format(copy, "amount - 1"))).ConstraintName);
        }

        [DbFact]
        public async Task A_revision_in_the_middle_of_a_month_gives_the_new_salary_with_a_notice_and_no_pro_rating()
        {
            using var db = World();
            var month = ThisMonth.AddMonths(-2);
            await SetSalary(db, Emp, 20000, new DateOnly(2020, 1, 1));
            await SetSalary(db, Emp, 26000, month.AddDays(14));
            var row = await Row(db, Emp, month);
            Assert.Equal(26000, row.SalaryAmount);
            Assert.Contains(row.Notices, n => n.StartsWith("Salary changed on") && n.Contains("20000.00"));
            Assert.Equal(20000, (await Row(db, Emp, month.AddMonths(-1))).SalaryAmount);
            var r = await Payroll(db).PayAsync(School, Req(Emp, 26000, month), Admin, true, default);
            Assert.True(r.Status, r.Message);
        }

        [DbFact]
        public async Task Joining_and_leaving_mid_month_are_payable_in_full_with_notices_and_outside_months_are_refused()
        {
            using var db = World();
            var joined = ThisMonth.AddMonths(-3).AddDays(14);
            var left = ThisMonth.AddMonths(-1).AddDays(9);
            db.Exec($@"update tb_employees set date_of_joining = date '{joined:yyyy-MM-dd}', date_of_leaving = date '{left:yyyy-MM-dd}',
                       employment_status_id = (select employment_status_id from lut_employment_status where status_code='RESIGNED'),
                       status_id = (select sid from lut_status where sname='Inactive' and stype='general status') where employee_id='{Emp}'");
            await SetSalary(db, Emp, 30000, joined);

            Assert.Contains((await Row(db, Emp, ThisMonth.AddMonths(-3))).Notices, n => n.StartsWith("Joined on"));
            var final = await Row(db, Emp, ThisMonth.AddMonths(-1));
            Assert.True(final.CanPay);                                   // resigned and inactive, but the final month stays payable
            Assert.Equal(30000, final.SalaryAmount);
            Assert.Contains(final.Notices, n => n.StartsWith("Left on"));
            Assert.True((await Payroll(db).PayAsync(School, Req(Emp, 30000, ThisMonth.AddMonths(-1)), Admin, true, default)).Status);

            Assert.Equal(409, (await Payroll(db).PayAsync(School, Req(Emp, 30000, ThisMonth.AddMonths(-4)), Admin, true, default)).StatusCode);
            Assert.Equal(409, (await Payroll(db).PayAsync(School, Req(Emp, 30000, ThisMonth), Admin, true, default)).StatusCode);
            Assert.DoesNotContain((await Payroll(db).GetMonthAsync(School, ThisMonth.Month, ThisMonth.Year, Admin, true, default)).Data!.Rows, r => r.EmployeeId == Emp);
        }

        [DbFact]
        public async Task An_inactive_or_resigned_employee_without_a_date_of_leaving_is_blocked_and_on_leave_is_payable()
        {
            using var db = World();
            foreach (var e in new[] { Emp, Emp2, Emp3 }) await SetSalary(db, e, 20000, new DateOnly(2020, 1, 1));
            db.Exec($"update tb_employees set status_id = (select sid from lut_status where sname='Inactive' and stype='general status') where employee_id='{Emp}'");
            db.Exec($"update tb_employees set employment_status_id = (select employment_status_id from lut_employment_status where status_code='RESIGNED') where employee_id='{Emp2}'");
            db.Exec($"update tb_employees set employment_status_id = (select employment_status_id from lut_employment_status where status_code='ON_LEAVE') where employee_id='{Emp3}'");

            foreach (var e in new[] { Emp, Emp2 })
            {
                Assert.Equal("Blocked", (await Row(db, e)).Status);
                Assert.Equal(409, (await Payroll(db).PayAsync(School, Req(e, 20000), Admin, true, default)).StatusCode);
            }
            Assert.True((await Payroll(db).PayAsync(School, Req(Emp3, 20000), Admin, true, default)).Status);
        }

        [DbFact]
        public async Task Future_months_future_payment_dates_and_other_modes_are_refused_and_back_dating_is_allowed()
        {
            using var db = World();
            await SetSalary(db, Emp, 20000, new DateOnly(2020, 1, 1));
            Assert.Equal(400, (await Payroll(db).PayAsync(School, Req(Emp, 20000, ThisMonth.AddMonths(1)), Admin, true, default)).StatusCode);
            Assert.Equal(400, (await Payroll(db).GetMonthAsync(School, ThisMonth.AddMonths(1).Month, ThisMonth.AddMonths(1).Year, Admin, true, default)).StatusCode);
            var future = Req(Emp, 20000);
            future.PaymentDate = Today.AddDays(1);
            Assert.Equal(400, (await Payroll(db).PayAsync(School, future, Admin, true, default)).StatusCode);
            Assert.Equal(400, (await Payroll(db).PayAsync(School, Req(Emp, 20000, mode: "Card"), Admin, true, default)).StatusCode);
            var back = Req(Emp, 20000, ThisMonth.AddMonths(-6));
            back.PaymentDate = ThisMonth.AddMonths(-5);
            Assert.True((await Payroll(db).PayAsync(School, back, Admin, true, default)).Status);
        }

        [DbFact]
        public async Task An_accountant_cannot_mark_their_own_salary_paid_but_a_school_admin_can()
        {
            using var db = World();
            await SetSalary(db, OwnEmployee, 20000, new DateOnly(2020, 1, 1));

            var row = await Row(db, OwnEmployee, user: Accountant, admin: false);
            Assert.True(row.IsOwn);
            Assert.False(row.CanPay);
            var refused = await Payroll(db).PayAsync(School, Req(OwnEmployee, 20000), Accountant, false, default);
            Assert.Equal(403, refused.StatusCode);
            Assert.Equal(PayrollService.OwnSalaryMessage, refused.Message);
            Assert.Equal(0, db.Scalar<long>("select count(*) from tb_salary_payments"));

            // the same person holding School Admin too (user 120 is the caller) may pay their own
            Assert.True((await Row(db, OwnEmployee, user: Accountant, admin: true)).CanPay);
            Assert.True((await Payroll(db).PayAsync(School, Req(OwnEmployee, 20000), Accountant, true, default)).Status);
        }

        [DbFact]
        public async Task An_accountant_cannot_void_their_own_salary_payment_but_a_school_admin_can()
        {
            using var db = World();
            await SetSalary(db, OwnEmployee, 20000, new DateOnly(2020, 1, 1));
            await SetSalary(db, Emp, 18000, new DateOnly(2020, 1, 1));
            var own = (await Payroll(db).PayAsync(School, Req(OwnEmployee, 20000), Admin, true, default)).Data!;
            var other = (await Payroll(db).PayAsync(School, Req(Emp, 18000), Admin, true, default)).Data!;

            Assert.False((await Row(db, OwnEmployee, user: Accountant, admin: false)).Payment!.CanVoid);
            Assert.True((await Row(db, Emp, user: Accountant, admin: false)).Payment!.CanVoid);
            var refused = await Payroll(db).VoidAsync(School, own.SalaryPaymentId, new FinanceVoidRequest { Reason = "mine" }, Accountant, false, default);
            Assert.Equal(403, refused.StatusCode);
            Assert.Equal(PayrollService.OwnVoidMessage, refused.Message);
            Assert.Equal(2, db.Scalar<long>("select count(*) from tb_salary_payments where status = 'Active'"));

            Assert.True((await Payroll(db).VoidAsync(School, other.SalaryPaymentId, new FinanceVoidRequest { Reason = "someone else's" }, Accountant, false, default)).Status);
            Assert.True((await Payroll(db).VoidAsync(School, own.SalaryPaymentId, new FinanceVoidRequest { Reason = "admin" }, Accountant, true, default)).Status);
        }

        [DbFact]
        public async Task Bulk_pay_records_each_salary_on_its_own_and_reports_every_row()
        {
            using var db = World();
            foreach (var e in new[] { Emp, Emp2, OwnEmployee }) await SetSalary(db, e, 20000, new DateOnly(2020, 1, 1));
            var r = await Payroll(db).PayBulkAsync(School, new BulkPaySalaryRequest
            {
                Month = ThisMonth.Month, Year = ThisMonth.Year, PaymentDate = Today, PaymentMode = "Bank Transfer", Reference = "batch 1",
                Items = new[] { Emp, OwnEmployee, Emp3, "NOPE", Emp2, Emp }.Select(e => new BulkPayItemRequest { EmployeeId = e, Amount = 20000 }).ToList()
            }, Accountant, false, default);

            Assert.True(r.Status, r.Message);
            Assert.Equal(new[] { true, false, false, false, true, false }, r.Data!.Results.Select(x => x.Paid));
            Assert.Equal((2, 4), (r.Data.PaidCount, r.Data.FailedCount));
            Assert.Equal(PayrollService.OwnSalaryMessage, r.Data.Results[1].Message);
            Assert.Equal(PayrollService.NotSetMessage, r.Data.Results[2].Message);
            Assert.Equal(PayrollService.AlreadyPaidMessage, r.Data.Results[5].Message);
            Assert.Equal(2, db.Scalar<long>("select count(distinct voucher_number) from tb_salary_payments"));
        }

        [DbFact]
        public async Task Voiding_an_entry_dated_in_an_earlier_month_needs_a_school_admin_and_is_counted()
        {
            using var db = World();
            await SetSalary(db, Emp, 20000, new DateOnly(2020, 1, 1));
            var req = Req(Emp, 20000, ThisMonth.AddMonths(-1));
            req.PaymentDate = ThisMonth.AddDays(-1);
            var paid = (await Payroll(db).PayAsync(School, req, Accountant, false, default)).Data!;
            Assert.False(paid.CanVoid);

            var no = await Payroll(db).VoidAsync(School, paid.SalaryPaymentId, new FinanceVoidRequest { Reason = "mistake" }, Accountant, false, default);
            Assert.Equal(403, no.StatusCode);
            Assert.Equal(PayrollService.EarlierMonthVoidMessage, no.Message);
            Assert.True((await Payroll(db).VoidAsync(School, paid.SalaryPaymentId, new FinanceVoidRequest { Reason = "mistake" }, Admin, true, default)).Status);

            var month = ThisMonth.AddMonths(-1);
            var data = (await Payroll(db).GetMonthAsync(School, month.Month, month.Year, Admin, true, default)).Data!;
            Assert.Equal(1, data.VoidedAfterMonthCount);
        }

        [DbFact]
        public async Task A_closed_academic_year_does_not_block_salaries_or_payroll()
        {
            using var db = World();
            db.Exec($"update tb_academic_years set is_current = false, closed_at = now() where school_id='{School}'");
            await SetSalary(db, Emp, 20000, new DateOnly(2020, 1, 1));
            var paid = await Payroll(db).PayAsync(School, Req(Emp, 20000), Admin, true, default);
            Assert.True(paid.Status, paid.Message);
            Assert.True((await Payroll(db).VoidAsync(School, paid.Data!.SalaryPaymentId, new FinanceVoidRequest { Reason = "x" }, Admin, true, default)).Status);
        }

        [DbFact]
        public async Task Another_school_sees_nothing_and_changes_nothing()
        {
            using var db = World();
            await SetSalary(db, Emp, 20000, new DateOnly(2020, 1, 1));
            var salaryId = db.Scalar<long>("select salary_id from tb_employee_salaries limit 1");
            var paid = (await Payroll(db).PayAsync(School, Req(Emp, 20000), Admin, true, default)).Data!;

            Assert.Equal(404, (await Salaries(db).GetAsync(OtherSchool, Emp, default)).StatusCode);
            Assert.Equal(404, (await Salaries(db).AddRevisionAsync(OtherSchool, Emp, new SalaryRevisionRequest { MonthlyAmount = 1 }, TaxDb.UserB, default)).StatusCode);
            Assert.Equal(404, (await Salaries(db).VoidRevisionAsync(OtherSchool, salaryId, new FinanceVoidRequest { Reason = "x" }, TaxDb.UserB, default)).StatusCode);
            Assert.Equal(404, (await Payroll(db).PayAsync(OtherSchool, Req(Emp, 20000), TaxDb.UserB, true, default)).StatusCode);
            Assert.Equal(404, (await Payroll(db).VoidAsync(OtherSchool, paid.SalaryPaymentId, new FinanceVoidRequest { Reason = "x" }, TaxDb.UserB, true, default)).StatusCode);
            var month = (await Payroll(db).GetMonthAsync(OtherSchool, ThisMonth.Month, ThisMonth.Year, TaxDb.UserB, true, default)).Data!;
            Assert.DoesNotContain(month.Rows, r => r.EmployeeId.StartsWith("GHS"));
            Assert.Equal(0, month.PaidCount);
            Assert.Equal("Active", db.Scalar<string>("select status from tb_salary_payments limit 1"));
        }

        // ---------------------------------------------------------------- the controller's own rule
        [Theory]
        [InlineData("School Admin", true, true)]
        [InlineData("Accountant", true, false)]
        [InlineData("Principal", false, false)]
        [InlineData("Teacher", false, false)]
        [InlineData("Admission Staff", false, false)]
        [InlineData("Store Keeper", false, false)]
        [InlineData("Student", false, false)]
        [InlineData("Guardian", false, false)]
        [InlineData("Driver", false, false)]
        [InlineData("Super Admin", false, false)]
        public async Task Only_a_school_admin_and_an_accountant_reach_salaries_and_only_a_school_admin_revises(string role, bool sees, bool revises)
        {
            var c = typeof(SchoolFinanceController);
            foreach (var name in new[] { "GetSalary", "GetPayroll", "Pay", "PayBulk", "VoidPayment" })
                Assert.Equal(sees, await EndpointRoleMatrixTests.TryAsync(c, c.GetMethod(name)!, role) == "REACHES");
            foreach (var name in new[] { "AddSalary", "VoidSalary" })
                Assert.Equal(revises, await EndpointRoleMatrixTests.TryAsync(c, c.GetMethod(name)!, role) == "REACHES");
        }
    }
}
