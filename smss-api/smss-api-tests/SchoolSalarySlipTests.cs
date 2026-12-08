using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.service;
using Xunit;
using Kit = smss_api_tests.SchoolLedgerTests;

namespace smss_api_tests
{
    /// <summary>School finance stage 7: the salary slip of one paid salary. The [DbFact] tests need script 33.</summary>
    public class SchoolSalarySlipTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private const long Admin = 121;
        private const string Emp = "GHS001EM001";
        private static readonly DateOnly Today = SchoolClock.Today();

        private static PayrollService Payroll(TaxDb db) => new(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance);

        [DbFact]
        public async Task A_slip_carries_the_school_header_and_the_amounts_locked_on_the_payment()
        {
            using var db = new TaxDb();
            var paid = await Kit.Salary(db, 700.33m, Today);
            // a later revision changes nothing on a slip already earned
            db.Exec($"insert into tb_employee_salaries (school_id, employee_id, monthly_amount, effective_from, recorded_by) values ('{School}', '{Emp}', 999999, date '2021-01-01', {Admin})");
            db.Exec($"update tb_schools set address_line1 = 'Hill Road', address_line2 = null, pincode = '560001', mobile_number = '9000000001', email = 'office@ghs.test' where school_id = '{School}'");

            var r = await Payroll(db).GetSlipAsync(School, paid.SalaryPaymentId, default);
            Assert.True(r.Status, r.Message);
            var s = r.Data!;
            var month = new DateOnly(Today.Year, Today.Month, 1).AddMonths(-1);
            Assert.Equal((700.33m, 700.33m, month.Month, month.Year, paid.VoucherNumber, Today, "Cash", Emp), (s.Amount, s.SalaryAmount, s.Month, s.Year, s.VoucherNumber, s.PaymentDate, s.PaymentMode, s.EmployeeId));
            Assert.Equal((db.Scalar<string>($"select school_name from tb_schools where school_id = '{School}'"), "Hill Road, 560001", "9000000001", "office@ghs.test"), (s.SchoolName, s.SchoolAddress, s.SchoolPhone, s.SchoolEmail));
            Assert.False(string.IsNullOrWhiteSpace(s.EmployeeName));
            Assert.False(string.IsNullOrWhiteSpace(s.DesignationName));
        }

        [DbFact]
        public async Task No_slip_for_a_voided_payment_a_missing_one_or_another_schools()
        {
            using var db = new TaxDb();
            var paid = await Kit.Salary(db, 500, Today);
            Assert.Equal(404, (await Payroll(db).GetSlipAsync(OtherSchool, paid.SalaryPaymentId, default)).StatusCode);
            Assert.Equal(404, (await Payroll(db).GetSlipAsync(School, 999999, default)).StatusCode);

            Assert.True((await Payroll(db).VoidAsync(School, paid.SalaryPaymentId, new FinanceVoidRequest { Reason = "wrong" }, Admin, true, default)).Status);
            var voided = await Payroll(db).GetSlipAsync(School, paid.SalaryPaymentId, default);
            Assert.Equal((409, (SalarySlipDto?)null), (voided.StatusCode, voided.Data));
            Assert.DoesNotContain("500", voided.Message.Replace(paid.VoucherNumber, ""));
        }

        [Fact]
        public async Task Only_the_school_admin_and_the_accountant_get_a_slip()
        {
            var action = typeof(SchoolFinanceController).GetMethod(nameof(SchoolFinanceController.GetSalarySlip))!;
            // there is no "my slip": an employee, whatever their role, is refused here
            foreach (var role in new[] { "School Admin", "Accountant", "Principal", "Teacher", "Student", "Guardian", "Admission Staff", "Store Keeper", "Super Admin", "Driver" })
            {
                var allowed = role is "School Admin" or "Accountant";
                var outcome = await EndpointRoleMatrixTests.TryAsync(typeof(SchoolFinanceController), action, role);
                Assert.True(allowed ? outcome == "REACHES" : outcome == "403", $"{role}: {outcome}");
            }
        }
    }
}
