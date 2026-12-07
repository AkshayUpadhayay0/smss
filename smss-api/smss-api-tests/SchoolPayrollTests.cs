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
        private static EmployeeRequest Form(TaxDb db, decimal? salary, DateOnly? from = null) => new()
        {
            DesignationId = db.Scalar<long>($"select designation_id from tb_employees where employee_id='{Emp}'"),
            DepartmentId = db.Scalar<long>($"select department_id from tb_employees where employee_id='{Emp}'"),
            EmployeeType = "Teaching", FirstName = "Fin", LastName = "Test", DateOfBirth = new DateOnly(1990, 1, 1), MobileNumber = "9876543210", Address = "Road 1",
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
    }
}
