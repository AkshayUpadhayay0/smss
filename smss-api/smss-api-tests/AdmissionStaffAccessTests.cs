using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Admission Staff got these on 22-23 Dec 2026: Promotion, Change Section, Transfer Certificates (and the student picker behind them), Employees, Add Employee, Staff Login,
    /// Student Login, Guardian Login and the create-login / resend-link actions on a student. Three limits keep that from being a way into other accounts:
    /// no salary, no School Admin / Principal / Accountant role handed out, and no change to (or password of) a login that already holds one of those roles.
    /// No database: controllers and services run against recording fakes.
    /// </summary>
    public class AdmissionStaffAccessTests
    {
        private static readonly CancellationToken Ct = default;
        private const string School = "SCH1";
        private static System.Security.Claims.ClaimsPrincipal U(string role) => Fake.User(School, 7, role);

        // ------------------------------------------------------------ student-record screens
        [Theory]
        [InlineData("School Admin", true)]
        [InlineData("Principal", true)]
        [InlineData("Admission Staff", true)]
        [InlineData("Accountant", false)]
        [InlineData("Teacher", false)]
        [InlineData("Student", false)]
        [InlineData("Store Keeper", false)]
        public async Task Promotion_section_change_and_transfer_certificates_are_open_to_the_three_roles_only(string role, bool allowed)
        {
            var promo = Fake.Of<IPromotionService>();
            var section = Fake.Of<ISectionChangeService>();
            var tc = Fake.Of<ITransferCertificateService>();
            var results = new[]
            {
                Fake.Code(await Fake.WithUser(new PromotionController(promo), U(role)).Pending(true, Ct)),
                Fake.Code(await Fake.WithUser(new SectionChangesController(section), U(role)).Check("S1", Ct)),
                Fake.Code(await Fake.WithUser(new TransferCertificatesController(tc), U(role)).List("S1", null, Ct)),
            };
            Assert.All(results, code => Assert.Equal(allowed, code != 403));
            Assert.Equal(allowed, Fake.ProxyOf(promo).Calls.Any() && Fake.ProxyOf(section).Calls.Any() && Fake.ProxyOf(tc).Calls.Any());
        }

        [Theory]
        [InlineData("School Admin", true)]
        [InlineData("Admission Staff", true)]
        [InlineData("Principal", false)]
        [InlineData("Accountant", false)]
        [InlineData("Teacher", false)]
        [InlineData("Student", false)]
        public async Task Student_and_guardian_login_lists_are_for_School_Admin_and_Admission_Staff(string role, bool allowed)
        {
            var svc = Fake.Of<ILoginDirectoryService>();
            var c = Fake.WithUser(new LoginDirectoryController(svc), U(role));
            Assert.Equal(allowed, Fake.Code(await c.Students(null, null, Ct)) != 403);
            Assert.Equal(allowed, Fake.Code(await c.Guardians(null, Ct)) != 403);
            Assert.Equal(allowed ? 2 : 0, Fake.ProxyOf(svc).Calls.Count);
        }

        [Theory]
        [InlineData("School Admin", true)]
        [InlineData("Admission Staff", true)]
        [InlineData("Teacher", true)]       // a class teacher (the service narrows them to their own sections)
        [InlineData("Principal", false)]
        [InlineData("Accountant", false)]
        public async Task Creating_a_student_login_is_school_wide_for_Admission_Staff(string role, bool allowed)
        {
            Func<object?[], object?> answer = _ => Fake.Ok(new StudentLoginCreatedDto());
            var svc = Fake.Of<IStudentLoginService>(new() { ["CreateStudentLoginAsync"] = answer, ["ResendLoginLinkAsync"] = answer });
            var c = Fake.WithUser(StudentControllerWith(svc), U(role));
            var created = await c.CreateLogin(School, "S1", Ct);
            var resent = await c.ResendLoginLink(School, "S1", Ct);
            Assert.Equal(allowed, Fake.Code(created) != 403);
            Assert.Equal(allowed, Fake.Code(resent) != 403);
        }

        [Theory]
        [InlineData("School Admin", true)]
        [InlineData("Admission Staff", true)]
        [InlineData("Teacher", false)]
        public async Task The_service_is_told_whether_the_caller_may_act_for_any_student(string role, bool schoolWide)
        {
            bool? seen = null;
            var svc = Fake.Of<IStudentLoginService>(new() { ["CreateStudentLoginAsync"] = (Func<object?[], object?>)(a => { seen = (bool)a[3]!; return Fake.Ok(new StudentLoginCreatedDto()); }) });
            await Fake.WithUser(StudentControllerWith(svc), U(role)).CreateLogin(School, "S1", Ct);
            Assert.Equal(schoolWide, seen);
        }

        private static StudentController StudentControllerWith(IStudentLoginService login) =>
            new(Fake.Of<IStudentService>(), login, Fake.Of<IMyStudentsService>(), Fake.Of<IStudentMyFeesService>(), Fake.Of<IStudentIdCardService>(), Fake.Of<IStudentPhotoService>());

        // ------------------------------------------------------------ Employees
        private static EmployeeController Employees(IEmployeeService svc, IStaffLoginService logins, string role) =>
            Fake.WithUser(new EmployeeController(svc, Fake.Of<IEmployeePhotoService>(), Fake.Of<IOnboardingService>(), logins), U(role));
        private static IStaffLoginService Logins(bool targetIsProtected) => Fake.Of<IStaffLoginService>(new() { ["HoldsProtectedRoleAsync"] = targetIsProtected });
        private static EmployeeRequest Req(decimal? salary = null) => new() { MonthlySalary = salary };

        [Theory]
        [InlineData("School Admin", true)]
        [InlineData("Admission Staff", true)]
        [InlineData("Principal", false)]
        [InlineData("Accountant", false)]
        [InlineData("Teacher", false)]
        public async Task The_employee_list_and_lookups_are_for_School_Admin_and_Admission_Staff(string role, bool allowed)
        {
            var svc = Fake.Of<IEmployeeService>();
            var c = Employees(svc, Logins(false), role);
            Assert.Equal(allowed, Fake.Code(await c.GetLookups(Ct)) != 403);
            Assert.Equal(allowed, Fake.Code(await c.List(null, null, null, null, null, null, 1, 10, Ct)) != 403);
            Assert.Equal(allowed, Fake.Code(await c.Get("E1", Ct)) != 403);
        }

        [Theory]
        [InlineData("School Admin", false)]
        [InlineData("Admission Staff", true)]
        public async Task Lookups_leave_out_the_protected_roles_for_Admission_Staff_only(string role, bool withoutProtected)
        {
            bool? seen = null;
            var svc = Fake.Of<IEmployeeService>(new() { ["GetLookupsAsync"] = (Func<object?[], object?>)(a => { seen = (bool)a[2]!; return Fake.Ok(new EmployeeLookupsDto()); }) });
            await Employees(svc, Logins(false), role).GetLookups(Ct);
            Assert.Equal(withoutProtected, seen);
        }

        [Fact]
        public async Task Admission_Staff_cannot_set_a_salary_when_adding_or_editing_an_employee_but_a_School_Admin_can()
        {
            var svc = Fake.Of<IEmployeeService>(new() { ["UpdateAsync"] = Fake.Ok(new EmployeeDto()) });
            var staff = Employees(svc, Logins(false), "Admission Staff");
            Assert.Equal(403, Fake.Code(await staff.Create(Req(25000), Ct)));
            Assert.Equal(403, Fake.Code(await staff.Update("E1", Req(25000), Ct)));
            Assert.Empty(Fake.ProxyOf(svc).Calls);
            Assert.NotEqual(403, Fake.Code(await staff.Update("E1", Req(), Ct)));                         // the same edit without a salary goes through
            var admin = Employees(Fake.Of<IEmployeeService>(new() { ["UpdateAsync"] = Fake.Ok(new EmployeeDto()) }), Logins(false), "School Admin");
            Assert.NotEqual(403, Fake.Code(await admin.Update("E1", Req(25000), Ct)));
        }

        [Fact]
        public async Task Admission_Staff_cannot_change_or_open_an_employee_who_holds_a_protected_role_but_a_School_Admin_can()
        {
            var ok = Fake.Ok(new EmployeeDto());
            var svc = Fake.Of<IEmployeeService>(new() { ["UpdateAsync"] = ok, ["ToggleStatusAsync"] = ok, ["RemovePhotoAsync"] = ok, ["CreateLoginAsync"] = Fake.Ok(new EmployeeLoginCreatedDto()) });
            var staff = Employees(svc, Logins(targetIsProtected: true), "Admission Staff");
            Assert.Equal(403, Fake.Code(await staff.Update("PRINCIPAL1", Req(), Ct)));
            Assert.Equal(403, Fake.Code(await staff.ToggleStatus("PRINCIPAL1", Ct)));
            Assert.Equal(403, Fake.Code(await staff.RemovePhoto("PRINCIPAL1", Ct)));
            Assert.Equal(403, Fake.Code(await staff.GetDocuments("PRINCIPAL1", false, Ct)));
            Assert.Equal(403, Fake.Code(await staff.CreateLogin("PRINCIPAL1", new CreateEmployeeLoginRequest { RoleIds = new() { 1 } }, Ct)));
            Assert.Empty(Fake.ProxyOf(svc).Calls);

            var admin = Employees(Fake.Of<IEmployeeService>(new() { ["UpdateAsync"] = ok, ["ToggleStatusAsync"] = ok }), Logins(targetIsProtected: true), "School Admin");
            Assert.NotEqual(403, Fake.Code(await admin.Update("PRINCIPAL1", Req(), Ct)));
            Assert.NotEqual(403, Fake.Code(await admin.ToggleStatus("PRINCIPAL1", Ct)));
        }

        [Theory]
        [InlineData("School Admin", false)]
        [InlineData("Admission Staff", true)]
        public async Task Create_login_is_told_to_refuse_the_protected_roles_for_Admission_Staff_only(string role, bool withoutProtected)
        {
            bool? seen = null;
            var svc = Fake.Of<IEmployeeService>(new() { ["CreateLoginAsync"] = (Func<object?[], object?>)(a => { seen = (bool)a[4]!; return Fake.Ok(new EmployeeLoginCreatedDto()); }) });
            await Employees(svc, Logins(false), role).CreateLogin("E1", new CreateEmployeeLoginRequest { RoleIds = new() { 5 } }, Ct);
            Assert.Equal(withoutProtected, seen);
        }

        // ------------------------------------------------------------ Staff Login
        private sealed class FakeStaffRepo : IStaffLoginRepository
        {
            private readonly Dictionary<string, List<string>> _roles = new()
            {
                ["PRIN1"] = new() { "Principal" }, ["ADM1"] = new() { "School Admin", "Teacher" }, ["ACC1"] = new() { "Accountant" },
                ["TCH1"] = new() { "Teacher" }, ["ADS1"] = new() { "Admission Staff" }, ["STK1"] = new() { "Store Keeper" },
            };
            public Task<List<StaffLoginRow>> ListAsync(string schoolId, string? search, long? roleId, int? activeStatusId, CancellationToken ct) =>
                Task.FromResult(_roles.Select(kv => new StaffLoginRow(kv.Key, kv.Key, kv.Value, true, true, true)).ToList());
            public Task<StaffLoginSecret?> GetSecretAsync(string schoolId, string loginId, CancellationToken ct) => Task.FromResult<StaffLoginSecret?>(new StaffLoginSecret(true, null));
            public Task<int?> GetActiveStatusIdAsync(CancellationToken ct) => Task.FromResult<int?>(1);
            public Task<List<string>> GetRoleNamesAsync(string schoolId, string loginId, CancellationToken ct) => Task.FromResult(_roles.TryGetValue(loginId, out var r) ? r : new List<string>());
        }
        private static StaffLoginService Svc() => new(new FakeStaffRepo(), NullLogger<StaffLoginService>.Instance);

        [Fact]
        public async Task The_staff_login_list_hides_School_Admin_Principal_and_Accountant_logins_from_Admission_Staff_only()
        {
            var full = (await Svc().ListAsync(School, null, null, Ct)).Data!.Select(r => r.LoginId).OrderBy(x => x).ToArray();
            Assert.Equal(new[] { "ACC1", "ADM1", "ADS1", "PRIN1", "STK1", "TCH1" }, full);
            var limited = (await Svc().ListAsync(School, null, null, Ct, hidePrivileged: true)).Data!.Select(r => r.LoginId).OrderBy(x => x).ToArray();
            Assert.Equal(new[] { "ADS1", "STK1", "TCH1" }, limited);
        }

        [Theory]
        [InlineData("PRIN1", true)]
        [InlineData("ADM1", true)]       // a Teacher who is also a School Admin is protected too
        [InlineData("ACC1", true)]
        [InlineData("TCH1", false)]
        [InlineData("ADS1", false)]
        [InlineData("STK1", false)]
        public async Task Admission_Staff_are_refused_the_password_of_a_protected_login(string loginId, bool protectedLogin)
        {
            var asStaff = await Svc().GetPasswordAsync(School, loginId, Ct, hidePrivileged: true);
            Assert.Equal(protectedLogin, asStaff.StatusCode == 403);
            var asAdmin = await Svc().GetPasswordAsync(School, loginId, Ct, hidePrivileged: false);
            Assert.NotEqual(403, asAdmin.StatusCode);
            Assert.Equal(protectedLogin, await Svc().HoldsProtectedRoleAsync(School, loginId, Ct));
        }

        [Theory]
        [InlineData("School Admin", false)]
        [InlineData("Admission Staff", true)]
        public async Task The_staff_login_controller_asks_for_the_limited_view_for_Admission_Staff_only(string role, bool hide)
        {
            bool? seen = null;
            var svc = Fake.Of<IStaffLoginService>(new() { ["ListAsync"] = (Func<object?[], object?>)(a => { seen = (bool)a[4]!; return Fake.Ok(new List<StaffLoginDto>()); }) });
            await Fake.WithUser(new StaffLoginsController(svc), U(role)).List(null, null, Ct);
            Assert.Equal(hide, seen);
            foreach (var other in new[] { "Principal", "Accountant", "Teacher", "Student" })
                Assert.Equal(403, Fake.Code(await Fake.WithUser(new StaffLoginsController(Fake.Of<IStaffLoginService>()), U(other)).List(null, null, Ct)));
        }
    }
}
