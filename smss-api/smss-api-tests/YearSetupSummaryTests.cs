using Microsoft.Extensions.Logging.Abstractions;
using smss_api.Controllers;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.service;
using smss_api_service_layer.@interface;
using Xunit;

namespace smss_api_tests
{
    /// <summary>GET api/AcademicYear/{id}/setup-summary: what a year has set up, and the school's previous year to copy from.</summary>
    public class YearSetupSummaryTests
    {
        private static TbAcademicYears Y(long id, string name, string start, string end, bool current = false, bool closed = false) =>
            new() { AcademicYearId = id, SchoolId = "SCH1", YearName = name, StartDate = DateOnly.Parse(start), EndDate = DateOnly.Parse(end), IsCurrent = current, ClosedAt = closed ? DateTime.UtcNow : null };

        private static (AcademicYearService Svc, Fake.Proxy Calls) Svc(TbAcademicYears? asked, params TbAcademicYears[] all)
        {
            var repo = Fake.Of<IAcademicYearRepository>(new()
            {
                ["GetByIdAsync"] = asked,
                ["GetBySchoolAsync"] = all.ToList(),
                ["GetSetupCountsAsync"] = (Func<object?[], object?>)(a => new YearSetupCounts { ClassesOffered = (int)(long)a[1]! }),   // the count echoes the year id, so each answer is traceable
            });
            return (new AcademicYearService(repo, NullLogger<AcademicYearService>.Instance), (Fake.Proxy)(object)repo);
        }

        [Fact]
        public async Task ThePreviousYear_IsTheLatestThatStartsBefore_ByDate_NotByIdOrder()
        {
            // ids are deliberately out of date order: id 3 starts AFTER id 10
            var asked = Y(7, "2027-28", "2027-04-01", "2028-03-31");
            var (svc, _) = Svc(asked, Y(10, "2025-26", "2025-04-01", "2026-03-31"), Y(3, "2026-27", "2026-04-01", "2027-03-31", current: true), asked, Y(99, "2028-29", "2028-04-01", "2029-03-31"));
            var r = await svc.GetSetupSummaryAsync("SCH1", 7);
            Assert.Equal(200, r.StatusCode);
            Assert.Equal(3, r.Data!.PreviousYear!.AcademicYearId);
            Assert.Equal("2026-27", r.Data.PreviousYear.YearName);
            Assert.Equal(7, r.Data.Counts.ClassesOffered);              // the viewed year's own counts
            Assert.Equal(3, r.Data.PreviousCounts!.ClassesOffered);     // and the previous year's, read separately
        }

        [Fact]
        public async Task TheSchoolsFirstYear_HasNoPreviousYear_AndNoPreviousCounts()
        {
            var asked = Y(1, "2026-27", "2026-04-01", "2027-03-31", current: true);
            var (svc, calls) = Svc(asked, asked, Y(2, "2027-28", "2027-04-01", "2028-03-31"));
            var r = await svc.GetSetupSummaryAsync("SCH1", 1);
            Assert.Equal(200, r.StatusCode);
            Assert.Null(r.Data!.PreviousYear);
            Assert.Null(r.Data.PreviousCounts);
            Assert.True(r.Data.IsCurrent);
            Assert.Equal(1, calls.Calls.Count(c => c == "GetSetupCountsAsync"));
        }

        [Fact]
        public async Task AClosedYear_IsReportedClosed()
        {
            var asked = Y(1, "2025-26", "2025-04-01", "2026-03-31", closed: true);
            var (svc, _) = Svc(asked, asked);
            Assert.True((await svc.GetSetupSummaryAsync("SCH1", 1)).Data!.IsClosed);
        }

        [Fact]
        public async Task AnotherSchoolsYear_Is404_LikeAMissingOne_AndNothingIsCounted()
        {
            var (svc, calls) = Svc(null);                       // the repository finds nothing for (this school, that id)
            var r = await svc.GetSetupSummaryAsync("SCH1", 55);
            Assert.Equal(404, r.StatusCode);
            Assert.Null(r.Data);
            Assert.DoesNotContain("GetSetupCountsAsync", calls.Calls);
            Assert.Equal(400, (await svc.GetSetupSummaryAsync(null, 55)).StatusCode);   // no school in the token
        }

        [Theory]
        [MemberData(nameof(Roles))]
        public async Task OnlyTheSchoolAdminAndThePrincipalMayRead_TheSchoolComesFromTheToken(string role, bool allowed)
        {
            string? school = null;
            var svc = Fake.Of<IAcademicYearService>(new()
            {
                ["GetSetupSummaryAsync"] = (Func<object?[], object?>)(a => { school = (string?)a[0]; return new ApiResponse<YearSetupSummaryDto> { Status = true, StatusCode = 200, Message = "ok", Data = new YearSetupSummaryDto() }; }),
            });
            var c = Fake.WithUser(new AcademicYearController(svc), Fake.User("TOKEN_SCHOOL", 5, role));
            var code = Fake.Code(await c.GetSetupSummary(7, default));
            Assert.Equal(allowed ? 200 : 403, code);
            Assert.Equal(allowed, Fake.ProxyOf(svc).Calls.Contains("GetSetupSummaryAsync"));
            if (allowed) Assert.Equal("TOKEN_SCHOOL", school);
        }

        public static IEnumerable<object[]> Roles() => Fake.AllRoles.Concat(new[] { "Driver", "Store Keeper" }).Select(r => new object[] { r, r is "School Admin" or "Principal" });

        // ------------------------------------------------------------------------------------------ against a real database
        private static AcademicYearService Real(TaxDb db) => new(new AcademicYearRepository(db.Ctx()), NullLogger<AcademicYearService>.Instance);

        [DbFact]
        public async Task Database_TheCountsAreTheYearsOwnActiveRows_OfThatSchoolOnly()
        {
            using var db = new TaxDb();
            var sch = TaxDb.SchoolA;
            var (yA, yB) = (TaxDb.YearA, db.Scalar<long>($"select min(academic_year_id) from tb_academic_years where school_id = '{TaxDb.SchoolB}'"));
            var act = "(select sid from lut_status where sname='Active' and stype='general status')";
            string Sql(string school, long y) => $@"select
              (select count(*) from tb_academic_year_classes where school_id='{school}' and academic_year_id={y} and status_id={act})::text || ',' ||
              (select count(*) from tb_academic_year_sections where school_id='{school}' and academic_year_id={y} and status_id={act})::text || ',' ||
              (select count(*) from tb_class_subjects where school_id='{school}' and academic_year_id={y} and coalesce(status_id,{act})={act})::text || ',' ||
              (select count(*) from tb_fee_structures where school_id='{school}' and academic_year_id={y} and isactive)::text || ',' ||
              (select count(*) from tb_class_teacher_assignments where school_id='{school}' and academic_year_id={y} and status_id={act} and effective_to is null)::text || ',' ||
              (select count(*) from tb_timetables where school_id='{school}' and academic_year_id={y} and state <> 'ARCHIVED')::text || ',' ||
              (select count(*) from tb_academic_year_schedules where school_id='{school}' and academic_year_id={y})::text || ',' ||
              (select count(*) from tb_report_schemes where school_id='{school}' and academic_year_id={y} and status_id={act})::text || ',' ||
              (select count(*) from tb_school_events where school_id='{school}' and academic_year_id={y} and status_id={act})::text";
            string Of(YearSetupCountsDto c) => $"{c.ClassesOffered},{c.SectionsOffered},{c.SubjectsMapped},{c.FeeStructures},{c.ClassTeachers},{c.Timetables},{c.SchedulesAssigned},{c.ReportSchemes},{c.Events}";

            var a = (await Real(db).GetSetupSummaryAsync(sch, yA)).Data!;
            Assert.Equal(db.Scalar<string>(Sql(sch, yA)), Of(a.Counts));
            Assert.True(a.Counts.ClassesOffered > 0 && a.Counts.SectionsOffered > 0);   // the demo school really has a year set up

            var b = (await Real(db).GetSetupSummaryAsync(TaxDb.SchoolB, yB)).Data!;
            Assert.Equal(db.Scalar<string>(Sql(TaxDb.SchoolB, yB)), Of(b.Counts));

            // school A can never ask about school B's year (the same 404 as a missing one)
            Assert.Equal(404, (await Real(db).GetSetupSummaryAsync(sch, yB)).StatusCode);
            Assert.Equal(404, (await Real(db).GetSetupSummaryAsync(sch, 99999999)).StatusCode);
        }

        [DbFact]
        public async Task Database_ANewYearWithNothingSetUp_ReportsAllZeros_AndPointsAtThePreviousYear()
        {
            using var db = new TaxDb();
            var sch = TaxDb.SchoolA;
            var years = Real(db);
            var cur = db.Scalar<string>($"select start_date::text from tb_academic_years where academic_year_id = {TaxDb.YearA}");
            var next = DateOnly.Parse(cur).AddYears(5);                                   // far enough to overlap nothing
            var made = await years.CreateAsync(sch, new CreateAcademicYearRequest { YearName = $"{next.Year}-{(next.Year + 1) % 100:D2}", StartDate = next, EndDate = next.AddYears(1).AddDays(-1) });
            Assert.True(made.Status, made.Message);
            var newId = ((AcademicYearResponse)made.Data!).AcademicYearId;

            var s = (await years.GetSetupSummaryAsync(sch, newId)).Data!;
            Assert.Equal("0,0,0,0,0,0,0,0,0", $"{s.Counts.ClassesOffered},{s.Counts.SectionsOffered},{s.Counts.SubjectsMapped},{s.Counts.FeeStructures},{s.Counts.ClassTeachers},{s.Counts.Timetables},{s.Counts.SchedulesAssigned},{s.Counts.ReportSchemes},{s.Counts.Events}");
            Assert.False(s.IsClosed);
            Assert.NotNull(s.PreviousYear);
            Assert.True(s.PreviousYear!.AcademicYearId != newId);
            Assert.True(s.PreviousCounts!.ClassesOffered >= 0);
        }
    }
}
