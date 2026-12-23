using Microsoft.AspNetCore.Mvc;
using smss_api.Controllers;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Who may use Student Leaving. Decision of 22 Dec 2026: School Admin, Principal AND Admission Staff (before: School Admin and Principal).
    /// Recording a leaving over UNPAID DUES (overrideDues) stays School Admin / Principal. From 23 Dec 2026 the student picker search is open to the same three roles for every scope.
    /// No database: the controllers run against a recording fake service.
    /// </summary>
    public class StudentLeavingAccessTests
    {
        private static readonly CancellationToken Ct = default;
        private static readonly string[] Allowed = { "School Admin", "Principal", "Admission Staff" };
        private static readonly string[] Refused = { "Accountant", "Teacher", "Student", "Guardian", "Store Keeper", "Driver", "Super Admin", "Custom Role" };
        public static IEnumerable<object[]> AllowedRoles() => Allowed.Select(r => new object[] { r });
        public static IEnumerable<object[]> RefusedRoles() => Refused.Select(r => new object[] { r });

        private static StudentLeavingController C(ILeavingService svc, string role) => Fake.WithUser(new StudentLeavingController(svc), Fake.User("SCH1", 7, role));
        private static RecordLeavingRequest Req(bool overrideDues = false) => new() { StudentId = "S1", Type = "LEFT", Reason = "Moved away", Confirm = true, OverrideDues = overrideDues, OverrideReason = overrideDues ? "Parents will pay next week" : null };

        [Theory, MemberData(nameof(AllowedRoles))]
        public async Task Every_action_reaches_the_service_for(string role)
        {
            var svc = Fake.Of<ILeavingService>();
            var c = C(svc, role);
            Assert.NotEqual(403, Fake.Code(await c.Check("S1", null, Ct)));
            Assert.NotEqual(403, Fake.Code(await c.Record(Req(), Ct)));
            Assert.NotEqual(403, Fake.Code(await c.CheckCorrection("S1", Ct)));
            Assert.NotEqual(403, Fake.Code(await c.Correct(new LeavingCorrectionRequest { StudentId = "S1", Reason = "A long enough reason", Confirm = true }, Ct)));
            Assert.NotEqual(403, Fake.Code(await c.Leavers(null, Ct)));
            Assert.Equal(new[] { "CheckAsync", "RecordAsync", "CheckCorrectionAsync", "CorrectAsync", "ListLeaversAsync" }, Fake.ProxyOf(svc).Calls);
        }

        [Theory, MemberData(nameof(RefusedRoles))]
        public async Task Every_action_is_refused_for(string role)
        {
            var svc = Fake.Of<ILeavingService>();
            var c = C(svc, role);
            Assert.Equal(403, Fake.Code(await c.Check("S1", null, Ct)));
            Assert.Equal(403, Fake.Code(await c.Record(Req(), Ct)));
            Assert.Equal(403, Fake.Code(await c.CheckCorrection("S1", Ct)));
            Assert.Equal(403, Fake.Code(await c.Correct(new LeavingCorrectionRequest { StudentId = "S1", Reason = "A long enough reason", Confirm = true }, Ct)));
            Assert.Equal(403, Fake.Code(await c.Leavers(null, Ct)));
            Assert.Empty(Fake.ProxyOf(svc).Calls);
        }

        [Theory]
        [InlineData("School Admin", true)]
        [InlineData("Principal", true)]
        [InlineData("Admission Staff", false)]
        public async Task Recording_over_unpaid_dues_is_School_Admin_or_Principal_only(string role, bool allowed)
        {
            var svc = Fake.Of<ILeavingService>();
            var r = await C(svc, role).Record(Req(overrideDues: true), Ct);
            if (allowed) { Assert.NotEqual(403, Fake.Code(r)); Assert.Contains("RecordAsync", Fake.ProxyOf(svc).Calls); }
            else { Assert.Equal(403, Fake.Code(r)); Assert.Empty(Fake.ProxyOf(svc).Calls); }
        }

        [Theory]
        [InlineData("LIVE", true)]
        [InlineData("LEFT", true)]
        [InlineData("PROMOTION_OUTCOME", true)]
        public async Task Admission_Staff_can_search_every_scope_the_student_picker_offers(string? scope, bool allowed)
        {
            var svc = Fake.Of<IStudentSearchService>();
            var c = Fake.WithUser(new StudentSearchController(svc), Fake.User("SCH1", 7, "Admission Staff"));
            var r = await c.Search("ann", scope, null, Ct);
            Assert.Equal(allowed, Fake.Code(r) != 403);
            Assert.Equal(allowed, Fake.ProxyOf(svc).Calls.Contains("SearchAsync"));
        }

        [Fact]
        public async Task The_Principal_and_School_Admin_still_search_every_scope()
        {
            foreach (var role in new[] { "School Admin", "Principal" })
            {
                var svc = Fake.Of<IStudentSearchService>();
                var c = Fake.WithUser(new StudentSearchController(svc), Fake.User("SCH1", 7, role));
                await c.Search("ann", "PROMOTION_OUTCOME", 3, Ct);
                Assert.Equal(new[] { "SearchAsync" }, Fake.ProxyOf(svc).Calls);
            }
        }
    }
}
