using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api.Helpers;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Who may bring students in without an application: "Add Existing Student" (direct entry) and the Excel student import.
    /// Decision of 20 Dec 2026: School Admin AND Admission Staff (before: School Admin only). Nobody else, and above all not the Principal.
    /// No database: the controllers run against a recording fake service, so "allowed" means "the call reached the service" and "refused" means a 403 with the service never reached.
    /// </summary>
    public class StudentOnboardingAccessTests
    {
        private static readonly CancellationToken Ct = default;
        private static readonly string[] Allowed = { "School Admin", "Admission Staff" };
        private static readonly string[] Refused = { "Principal", "Accountant", "Teacher", "Student", "Guardian", "Store Keeper", "Driver", "Super Admin", "Custom Role" };

        private static IFormFile Xlsx() => new FormFile(new MemoryStream(new byte[] { 1, 2, 3 }), 0, 3, "file", "students.xlsx");
        private static IOnboardingService CompleteSetup()
        {
            var store = new OnbStore();
            store.Complete(OnbStore.A);
            return new OnboardingService(new FakeOnbRepo(store), NullLogger<OnboardingService>.Instance);
        }

        private static bool Is403(IActionResult r) => r is ObjectResult o && o.StatusCode == 403;

        public static IEnumerable<object[]> AllowedRoles() => Allowed.Select(r => new object[] { r });
        public static IEnumerable<object[]> RefusedRoles() => Refused.Select(r => new object[] { r });

        [Theory, MemberData(nameof(AllowedRoles))]
        public async Task Add_Existing_Student_reaches_the_service_for(string role)
        {
            var svc = Fake.Of<IStudentOnboardingService>();
            var c = Fake.WithUser(new StudentOnboardingController(svc, CompleteSetup()), Fake.User(OnbStore.A, 11, role));
            var result = await c.CreateExistingStudent(OnbStore.A, new DirectStudentEntryRequestDto(), Ct);
            Assert.NotEqual(403, Fake.Code(result));
            Assert.Contains("CreateDirectEntryAsync", Fake.ProxyOf(svc).Calls);
        }

        [Theory, MemberData(nameof(RefusedRoles))]
        public async Task Add_Existing_Student_is_refused_for(string role)
        {
            var svc = Fake.Of<IStudentOnboardingService>();
            var c = Fake.WithUser(new StudentOnboardingController(svc, CompleteSetup()), Fake.User(OnbStore.A, 11, role));
            var result = await c.CreateExistingStudent(OnbStore.A, new DirectStudentEntryRequestDto(), Ct);
            Assert.Equal(403, Fake.Code(result));
            Assert.Empty(Fake.ProxyOf(svc).Calls);
        }

        [Theory, MemberData(nameof(AllowedRoles))]
        public async Task Student_import_reaches_the_service_for(string role)
        {
            var file = new ImportFileResult { Content = new byte[] { 1, 2, 3 }, FileName = "students.xlsx" };
            var svc = Fake.Of<IStudentImportService>(new Dictionary<string, object?> { ["TemplateAsync"] = file, ["ErrorReportAsync"] = file });
            var c = Fake.WithUser(new StudentImportController(svc, CompleteSetup()), Fake.User(OnbStore.A, 11, role));
            Assert.False(Is403(await c.Template(Ct)));
            Assert.False(Is403(await c.Preview(Xlsx(), Ct)));
            Assert.False(Is403(await c.Commit(Xlsx(), false, false, null, Ct)));
            Assert.False(Is403(await c.ErrorReport(Xlsx(), Ct)));
            var calls = Fake.ProxyOf(svc).Calls;
            foreach (var m in new[] { "TemplateAsync", "PreviewAsync", "CommitAsync", "ErrorReportAsync" }) Assert.Contains(m, calls);
        }

        [Theory, MemberData(nameof(RefusedRoles))]
        public async Task Student_import_is_refused_on_every_action_for(string role)
        {
            var svc = Fake.Of<IStudentImportService>();
            var c = Fake.WithUser(new StudentImportController(svc, CompleteSetup()), Fake.User(OnbStore.A, 11, role));
            Assert.Equal(403, Fake.Code(await c.Template(Ct)));
            Assert.Equal(403, Fake.Code(await c.Preview(Xlsx(), Ct)));
            Assert.Equal(403, Fake.Code(await c.Commit(Xlsx(), false, false, null, Ct)));
            Assert.Equal(403, Fake.Code(await c.ErrorReport(Xlsx(), Ct)));
            Assert.Empty(Fake.ProxyOf(svc).Calls);
        }

        [Fact]
        public async Task An_Admission_Staff_login_still_cannot_reach_another_school_through_the_route_id()
        {
            var svc = Fake.Of<IStudentOnboardingService>();
            var c = Fake.WithUser(new StudentOnboardingController(svc, CompleteSetup()), Fake.User(OnbStore.A, 11, "Admission Staff"));
            var result = await c.CreateExistingStudent(OnbStore.B, new DirectStudentEntryRequestDto(), Ct);
            Assert.Equal(403, Fake.Code(result));
            Assert.Empty(Fake.ProxyOf(svc).Calls);
        }

        [Fact]
        public void The_new_permission_is_exactly_School_Admin_and_Admission_Staff()
        {
            foreach (var role in Allowed) Assert.True(Fake.User(OnbStore.A, 1, role).CanOnboardStudents(), role);
            foreach (var role in Refused) Assert.False(Fake.User(OnbStore.A, 1, role).CanOnboardStudents(), role);
        }
    }
}
