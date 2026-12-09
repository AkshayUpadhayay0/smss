using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.repository;
using smss_api_service_layer.helper;
using smss_api_service_layer.service;
using Xunit;
using Kit = smss_api_tests.SchoolLedgerTests;

namespace smss_api_tests
{
    /// <summary>Script 36: salary slips print the name and designation as they were when the salary was paid, and old payments are backfilled once. The [DbFact] tests need scripts 33 to 36.</summary>
    public class SalarySlipSnapshotTests
    {
        private const string School = TaxDb.SchoolA;
        private const string Emp = "GHS001EM001", Emp2 = "GHS001EM005";
        private static readonly DateOnly Today = SchoolClock.Today();

        [DbFact]
        public async Task A_salary_slip_prints_the_name_and_designation_as_they_were_when_the_salary_was_paid()
        {
            using var db = new TaxDb();
            var paid = await Kit.Salary(db, 700.33m, Today);
            var (name, designation) = (db.Scalar<string>($"select employee_name_snapshot from tb_salary_payments where salary_payment_id = {paid.SalaryPaymentId}"),
                db.Scalar<string>($"select designation_snapshot from tb_salary_payments where salary_payment_id = {paid.SalaryPaymentId}"));
            Assert.False(string.IsNullOrWhiteSpace(name));
            Assert.False(string.IsNullOrWhiteSpace(designation));

            // the person is renamed and moved to another designation afterwards: the slip does not follow
            db.Exec($"update tb_employees set first_name = 'Renamed', last_name = 'Later' where employee_id = '{Emp}' and school_id = '{School}'");
            db.Exec($@"update tb_employees set designation_id = (select designation_id from tb_employee_designations where school_id = '{School}' and designation_id <> (select designation_id from tb_employees where employee_id = '{Emp}' and school_id = '{School}') limit 1)
                       where employee_id = '{Emp}' and school_id = '{School}'");
            var slip = (await new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance).GetSlipAsync(School, paid.SalaryPaymentId, default)).Data!;
            Assert.Equal((name, designation), (slip.EmployeeName, slip.DesignationName));
            Assert.DoesNotContain("Renamed", slip.EmployeeName);
        }

        [DbFact]
        public async Task Script_36_gives_old_salary_payments_the_current_name_and_designation_once_and_changes_nothing_else()
        {
            using var db = new TaxDb();
            var paid = await Kit.Salary(db, 500, Today);
            var second = await Kit.Salary(db, 600, Today, employee: Emp2);
            // the shape before the script: no refund table, no snapshot columns
            db.Exec("drop table tb_fee_refunds");
            db.Exec("alter table tb_salary_payments drop column employee_name_snapshot, drop column designation_snapshot");
            var script = File.ReadAllText(Path.Combine(DocsRoot(), "Docs", "smss-fin-s6-refunds-RUN-ME.sql"));
            var salariesBefore = db.Scalar<string>("select md5(string_agg(to_jsonb(p)::text, '|' order by salary_payment_id)) from tb_salary_payments p");
            var feesBefore = db.Scalar<string>("select md5(coalesce(string_agg(p::text, '|' order by payment_id), '')) from tb_fee_payments p");

            db.Exec(script);
            Assert.Equal(0, db.Scalar<int>("select count(*) from tb_fee_refunds"));
            Assert.Equal(2, db.Scalar<int>("select count(*) from tb_salary_payments where employee_name_snapshot is not null and designation_snapshot is not null"));
            var expected = db.Scalar<string>($@"select concat_ws(' ', nullif(btrim(e.first_name), ''), nullif(btrim(e.middle_name), ''), nullif(btrim(e.last_name), '')) || '|' || d.designation_name
                from tb_employees e join tb_employee_designations d on d.designation_id = e.designation_id where e.employee_id = '{Emp}' and e.school_id = '{School}'");
            Assert.Equal(expected, db.Scalar<string>($"select employee_name_snapshot || '|' || designation_snapshot from tb_salary_payments where salary_payment_id = {paid.SalaryPaymentId}"));
            Assert.Equal(feesBefore, db.Scalar<string>("select md5(coalesce(string_agg(p::text, '|' order by payment_id), '')) from tb_fee_payments p"));
            Assert.Equal(salariesBefore, db.Scalar<string>("select md5(string_agg((to_jsonb(p) - 'employee_name_snapshot' - 'designation_snapshot')::text, '|' order by salary_payment_id)) from tb_salary_payments p"));

            // a later rename never rewrites a snapshot, and a second run changes nothing
            db.Exec($"update tb_employees set first_name = 'Renamed' where employee_id = '{Emp}' and school_id = '{School}'");
            db.Exec(script);
            Assert.Equal(expected, db.Scalar<string>($"select employee_name_snapshot || '|' || designation_snapshot from tb_salary_payments where salary_payment_id = {paid.SalaryPaymentId}"));
            Assert.Equal(second.SalaryPaymentId, db.Scalar<long>($"select salary_payment_id from tb_salary_payments where salary_payment_id = {second.SalaryPaymentId}"));
        }

        private static string DocsRoot()
        {
            var dir = AppContext.BaseDirectory;
            while (dir != null && !Directory.Exists(Path.Combine(dir, "Docs"))) dir = Path.GetDirectoryName(dir);
            return dir ?? throw new DirectoryNotFoundException("Docs folder not found above the test binaries.");
        }
    }
}
