using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Stage 4: the timetable's SETUP reads need an explicit year; the self-service "today" reads (a teacher's own grid, a student's grid) keep the server's year.
    /// </summary>
    public class YearScopedReadTests
    {
        private static (TimetableService Svc, Fake.Proxy Calls) Timetable(string? ownLogin = "E1")
        {
            var repo = Fake.Of<ITimetableRepository>(new()
            {
                ["GetStatusIdByNameAsync"] = (int?)1,
                ["GetUserLoginIdAsync"] = ownLogin,
                ["GetSectionAsync"] = new SectionRef(5, 3, "A", "Class 3", 1, 1, 1),
                ["GetTeacherAsync"] = new TtTeacherRow("E1", "Asha", null, "Rao", "Teaching", 1, false, "Teacher"),
            });
            var versions = new TimetableVersionService(repo, NullLogger<TimetableVersionService>.Instance);
            var access = Fake.Of<IStudentAccessService>(new() { ["YearAsync"] = new StudentYear { AcademicYearId = 9, AcademicYearName = "2026-27", IsCurrent = true } });
            return (new TimetableService(repo, NullLogger<TimetableService>.Instance, versions, access), (Fake.Proxy)(object)repo);
        }

        [Fact]
        public async Task Route_GET_Timetable_Lookups_WithoutAYear_Is400_AndNeverAssumesTheYearCoveringToday()
        {
            var (svc, calls) = Timetable();
            var r = await svc.GetLookupsAsync("SCH1", 5, null, default);
            Assert.Equal(400, r.StatusCode);
            Assert.Equal("academicYearId is required.", r.Message);
            Assert.DoesNotContain("GetYearContainingAsync", calls.Calls);
            Assert.DoesNotContain("GetSubjectsOfSectionAsync", calls.Calls);
        }

        [Fact]
        public async Task Route_GET_Timetable_Teacher_ASchoolAdminReadingATeacher_WithoutAYear_Is400()
        {
            var (svc, calls) = Timetable();
            var r = await svc.GetTeacherGridAsync("SCH1", 1, true, "E1", null, default);
            Assert.Equal(400, r.StatusCode);
            Assert.Equal("academicYearId is required.", r.Message);
            Assert.DoesNotContain("GetYearContainingAsync", calls.Calls);
            Assert.DoesNotContain("GetTeacherEntriesAsync", calls.Calls);
        }

        [Fact]
        public async Task SelfService_ATeacherReadingTheirOwnGrid_StillGetsTheYearCoveringToday()
        {
            var (svc, calls) = Timetable(ownLogin: "E1");
            await svc.GetTeacherGridAsync("SCH1", 1, false, "E1", null, default);        // the route for "me" by id
            Assert.Contains("GetYearContainingAsync", calls.Calls);

            var (my, myCalls) = Timetable(ownLogin: "E1");
            await my.GetMyGridAsync("SCH1", 1, null, default);                            // GET api/Timetable/my
            Assert.Contains("GetYearContainingAsync", myCalls.Calls);
        }

        [Fact]
        public async Task SelfService_AStudentsOwnGrid_StillResolvesTheYearItself()
        {
            var (svc, calls) = Timetable(ownLogin: "S1");
            await svc.GetStudentMyGridAsync("SCH1", 1, default);                         // GET api/Timetable/student/my (no year parameter)
            Assert.Contains("GetYearAsync", calls.Calls);                                // the year the one student rule named
            Assert.DoesNotContain("GetYearContainingAsync", calls.Calls);
        }

        [Fact]
        public async Task ATeacherStillCannotReadAnotherTeachersGrid()
        {
            var (svc, _) = Timetable(ownLogin: "E2");
            Assert.Equal(403, (await svc.GetTeacherGridAsync("SCH1", 1, false, "E1", null, default)).StatusCode);
        }
    }
}
