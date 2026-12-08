using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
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
    /// <summary>
    /// The CSV exports of the transactions list, cash book and payroll month are built in the browser from these three reads, so the reads are what
    /// must hold the line: one school only (from the token), School Admin and Accountant only, and pages of 100 that add up to the whole list.
    /// </summary>
    public class SchoolFinanceExportSourceTests
    {
        private const string School = TaxDb.SchoolA, OtherSchool = TaxDb.SchoolB;
        private static readonly DateOnly Today = SchoolClock.Today();

        private static ControllerContext As(string school) => new()
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim(ClaimTypes.NameIdentifier, "121"), new Claim("school_id", school), new Claim(ClaimTypes.Role, "Accountant") }, "test"))
            }
        };

        private static (T Data, string Json) Read<T>(IActionResult result)
        {
            var response = Assert.IsType<ApiResponse<T>>(Assert.IsType<ObjectResult>(result).Value);
            Assert.True(response.Status, response.Message);
            return (response.Data!, JsonSerializer.Serialize(response, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        }

        [DbFact]
        public async Task The_reads_behind_the_exports_hold_one_school_only_and_page_to_the_whole_list()
        {
            using var db = new TaxDb();
            await Kit.Mixed(db);
            for (var i = 0; i < 120; i++) Kit.Fee(db, Today, 1);
            await Kit.Book(db, FinanceRules.Expense, 5432.19m, Today, school: OtherSchool);

            SchoolLedgerController Ledger(string school) =>
                new(new SchoolLedgerService(new SchoolLedgerRepository(db.Ctx()), NullLogger<SchoolLedgerService>.Instance)) { ControllerContext = As(school) };
            SchoolFinanceController Finance(string school) =>
                new(new EmployeeSalaryService(new SchoolPayrollRepository(db.Ctx()), NullLogger<EmployeeSalaryService>.Instance),
                    new PayrollService(new SchoolPayrollRepository(db.Ctx()), NullLogger<PayrollService>.Instance)) { ControllerContext = As(school) };
            async Task<(List<LedgerLineDto> Lines, string Json, int Total)> All(string school)
            {
                var lines = new List<LedgerLineDto>();
                var json = "";
                for (var page = 1; ; page++)
                {
                    var (data, body) = Read<LedgerPageDto>(await Ledger(school).GetTransactions(Today.AddDays(-40), Today, null, null, null, null, null, default, true, page, 100));
                    lines.AddRange(data.Items);
                    json += body;
                    if (page * data.PageSize >= data.TotalCount) return (lines, json, data.TotalCount);
                }
            }

            var mine = await All(School);
            Assert.True(mine.Total > 100, "the list must need a second page");
            Assert.Equal(mine.Total, mine.Lines.Count);
            Assert.Equal(mine.Total, mine.Lines.Select(l => (l.SourceType, l.SourceId)).Distinct().Count());
            var theirs = await All(OtherSchool);
            Assert.Contains(theirs.Lines, l => l.Amount == 5432.19m);
            Assert.Empty(mine.Lines.Select(l => (l.SourceType, l.SourceId)).Intersect(theirs.Lines.Select(l => (l.SourceType, l.SourceId))));
            Assert.DoesNotContain("5432.19", mine.Json);

            var month = Today.AddMonths(-1);
            var myEmployees = Read<PayrollMonthDto>(await Finance(School).GetPayroll(month.Month, month.Year, default)).Data.Rows.Select(r => r.EmployeeId).ToList();
            Assert.NotEmpty(myEmployees);
            var theirPayroll = Read<PayrollMonthDto>(await Finance(OtherSchool).GetPayroll(month.Month, month.Year, default));
            var theirBook = Read<CashBookDto>(await Ledger(OtherSchool).GetCashBook(Today.AddDays(-2), default));
            foreach (var employee in myEmployees)
                foreach (var body in new[] { theirs.Json, theirPayroll.Json, theirBook.Json })
                    Assert.DoesNotContain(employee, body);
            Assert.Empty(theirBook.Data.Entries);   // the salary and fee of that day are the first school's
            Assert.NotEmpty(Read<CashBookDto>(await Ledger(School).GetCashBook(Today.AddDays(-2), default)).Data.Entries);
        }

        [Fact]
        public async Task Only_a_school_admin_or_accountant_can_read_what_is_exported()
        {
            var reads = new[]
            {
                (typeof(SchoolLedgerController), nameof(SchoolLedgerController.GetTransactions)),
                (typeof(SchoolLedgerController), nameof(SchoolLedgerController.GetCashBook)),
                (typeof(SchoolFinanceController), nameof(SchoolFinanceController.GetPayroll))
            };
            foreach (var (controller, name) in reads)
                foreach (var role in new[] { "School Admin", "Accountant", "Principal", "Teacher", "Student", "Guardian", "Admission Staff", "Store Keeper", "Super Admin", "Driver" })
                {
                    var outcome = await EndpointRoleMatrixTests.TryAsync(controller, controller.GetMethod(name)!, role);
                    Assert.True(role is "School Admin" or "Accountant" ? outcome == "REACHES" : outcome == "403", $"{name} as {role}: {outcome}");
                }
        }
    }
}
