using System.Reflection;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.service;
using smss_api_service_layer.@interface;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Year-scoped setup, round 1: (1) a school is registered WITH its current academic year, in one transaction, named by the server;
    /// (2) a year's name always matches its dates (YYYY-YY, or YYYY inside one calendar year), on create and edit;
    /// (3) the setup routes that used to fall back to the current year now require an explicit year.
    /// </summary>
    public class YearScopedSetupTests
    {
        private static DateOnly Today => SchoolClock.Today();

        // ------------------------------------------------------------------------------------------ the name rule
        [Theory]
        [InlineData("2026-04-01", "2027-03-31", "2026-27")]
        [InlineData("2027-01-01", "2027-12-31", "2027")]          // January to December sits inside one calendar year
        [InlineData("2099-04-01", "2100-03-31", "2099-00")]       // the century boundary keeps two digits
        [InlineData("2025-10-01", "2026-09-30", "2025-26")]
        public void TheNameIsDerivedFromTheDates(string from, string to, string expected) =>
            Assert.Equal(expected, AcademicYearRules.NameFor(DateOnly.Parse(from), DateOnly.Parse(to)));

        [Fact]
        public void ADateRangeSpanningMoreThanTwoCalendarYears_HasNoName()
        {
            Assert.Null(AcademicYearRules.NameFor(new DateOnly(2026, 1, 1), new DateOnly(2028, 6, 1)));
            Assert.Contains("at most two calendar years", AcademicYearRules.CheckName("2026-28", new DateOnly(2026, 1, 1), new DateOnly(2028, 6, 1)));
        }

        [Theory]
        [InlineData("2026-2027")]   // the long form
        [InlineData("26-27")]
        [InlineData("2026/27")]
        [InlineData("2027-28")]     // right format, wrong year for these dates
        [InlineData(" 2026-27 ")]   // trimmed first, so this one is FINE (see the next test)
        public void CheckName_RefusesAnythingButTheExactName(string name)
        {
            var msg = AcademicYearRules.CheckName(name, new DateOnly(2026, 4, 1), new DateOnly(2027, 3, 31));
            if (name.Trim() == "2026-27") Assert.Null(msg);
            else { Assert.NotNull(msg); Assert.Contains("\"2026-27\"", msg); }
        }

        // ------------------------------------------------------------------------------------------ create / edit a year: the name rule (service level)
        [Fact]
        public async Task CreatingOrEditingAYear_WithAWrongName_Is400_ANamedMessage_AndNothingIsWritten()
        {
            var repo = Fake.Of<IAcademicYearRepository>(new() { ["GetStatusIdByNameAsync"] = (int?)1, ["ExistsAsync"] = false, ["GetByIdAsync"] = new TbAcademicYears { AcademicYearId = 5, SchoolId = "SCH1", YearName = "2026-27", StartDate = new DateOnly(2026, 4, 1), EndDate = new DateOnly(2027, 3, 31) } });
            var svc = new AcademicYearService(repo, NullLogger<AcademicYearService>.Instance);
            var create = await svc.CreateAsync("SCH1", new CreateAcademicYearRequest { YearName = "2026-2027", StartDate = new DateOnly(2026, 4, 1), EndDate = new DateOnly(2027, 3, 31) });
            Assert.Equal(400, create.StatusCode);
            Assert.Contains("2026-27", create.Message);
            var edit = await svc.UpdateAsync("SCH1", 5, new UpdateAcademicYearRequest { YearName = "Session one", StartDate = new DateOnly(2026, 4, 1), EndDate = new DateOnly(2027, 3, 31) });
            Assert.Equal(400, edit.StatusCode);
            var calls = ((Fake.Proxy)(object)repo).Calls;
            Assert.DoesNotContain("AddAsync", calls);
            Assert.DoesNotContain("SaveChangesAsync", calls);
        }

        // ------------------------------------------------------------------------------------------ registration: the year plan
        private static CurrentAcademicYearRequest Year(int? startYear = null, DateOnly? start = null, DateOnly? end = null) => new() { StartYear = startYear ?? Today.Year, StartDate = start, EndDate = end };

        [Fact]
        public void Defaults_AreOneAprilToThirtyFirstMarch_AndTheNameIsGenerated()
        {
            var p = AcademicYearRules.ForRegistration(Year(2026), new DateOnly(2026, 12, 2));
            Assert.Null(p.Error);
            Assert.Equal(new DateOnly(2026, 4, 1), p.Start);
            Assert.Equal(new DateOnly(2027, 3, 31), p.End);
            Assert.Equal("2026-27", p.Name);
            Assert.Empty(p.Warnings);                                                       // 2 Dec 2026 is inside it
        }

        [Fact]
        public void AJanuaryToDecemberYear_IsNamedWithOneYear()
        {
            var p = AcademicYearRules.ForRegistration(Year(2027, new DateOnly(2027, 1, 1), new DateOnly(2027, 12, 31)), new DateOnly(2027, 2, 1));
            Assert.Null(p.Error);
            Assert.Equal("2027", p.Name);
        }

        [Fact]
        public void AStartDateAlone_MeansOneYearFromIt()
        {
            var p = AcademicYearRules.ForRegistration(Year(2026, new DateOnly(2026, 6, 1)), new DateOnly(2026, 12, 2));
            Assert.Null(p.Error);
            Assert.Equal(new DateOnly(2027, 5, 31), p.End);
            Assert.Equal("2026-27", p.Name);
        }

        [Fact]
        public void TodayOutsideTheYear_IsAWarning_NotARefusal()
        {
            var next = AcademicYearRules.ForRegistration(Year(2027), new DateOnly(2026, 12, 2));     // starts after today
            Assert.Null(next.Error);
            Assert.Single(next.Warnings);
            Assert.Contains("Today is not inside 2027-28", next.Warnings[0]);
            var past = AcademicYearRules.ForRegistration(Year(2025), new DateOnly(2026, 12, 2));     // ended before today
            Assert.Null(past.Error);
            Assert.Single(past.Warnings);
        }

        [Theory]
        [InlineData(null, null, null, "required")]                     // no year at all (null request is tested separately)
        [InlineData(2040, null, null, "start year must be between")]
        [InlineData(2020, null, null, "start year must be between")]
        [InlineData(2026, null, "2027-03-31", "start date as well")]   // only an end date
        [InlineData(2026, "2027-04-01", "2028-03-31", "must fall in the start year")]
        [InlineData(2026, "2026-04-01", "2026-04-01", "after the start date")]
        [InlineData(2026, "2026-04-01", "2026-09-01", "between 300 and 400 days")]
        [InlineData(2026, "2026-01-01", "2027-06-30", "between 300 and 400 days")]
        public void BadYears_AreRefusedWithAClearMessage(int? startYear, string? start, string? end, string fragment)
        {
            var req = new CurrentAcademicYearRequest { StartYear = startYear, StartDate = start == null ? null : DateOnly.Parse(start), EndDate = end == null ? null : DateOnly.Parse(end) };
            var p = AcademicYearRules.ForRegistration(req, new DateOnly(2026, 12, 2));
            Assert.NotNull(p.Error);
            Assert.Contains(fragment, p.Error, StringComparison.OrdinalIgnoreCase);
        }

        [Fact]
        public void ARegistrationWithoutAYear_IsRefused_AndTheClientCanNeverSendTheName()
        {
            Assert.NotNull(AcademicYearRules.ForRegistration(null, Today).Error);
            var props = typeof(CurrentAcademicYearRequest).GetProperties(BindingFlags.Public | BindingFlags.Instance).Select(p => p.Name).ToList();
            Assert.Equal(new[] { "EndDate", "StartDate", "StartYear" }, props.OrderBy(x => x).ToArray());   // no name, no status, no current flag
        }

        // ------------------------------------------------------------------------------------------ registration service (hand-made fake: it must see the year handed to the repository)
        private sealed class FakeRegRepo : ISchoolRegistrationRepository
        {
            public TbSchools? AddedSchool; public TbAcademicYears? AddedYear; public bool ThrowOnAdd; public bool Committed;
            public Task<List<TbSchools>> GetSchoolsAsync() => Task.FromResult(new List<TbSchools>());
            public Task<TbSchools?> GetSchoolByIdAsync(string schoolId, bool track = false) => Task.FromResult<TbSchools?>(null);
            public Task<long> GetNextSchoolNumberAsync() => Task.FromResult(1L);
            public Task<int> GetSchoolCountForDateAsync(DateOnly date, CancellationToken ct) => Task.FromResult(0);
            public Task<int> GetSchoolCountForShortCodePrefixAsync(string prefix, CancellationToken ct) => Task.FromResult(0);
            public Task<long?> GetRoleIdByNameAsync(string roleName) => Task.FromResult<long?>(2);
            public Task<List<string>> GetDuplicateFieldsAsync(string? schoolCode, string? gstin, string? pan, string? excludeSchoolId = null, string? email = null, string? mobile = null) => Task.FromResult(new List<string>());
            public Task AddSchoolWithAdminUserAsync(TbSchools school, TbUsers user, TbSchoolSubscription subscription, TbAcademicYears currentYear, IReadOnlyList<TbFinanceCategory> financeCategories)
            {
                if (ThrowOnAdd) throw new InvalidOperationException("the year insert failed");
                AddedSchool = school; AddedYear = currentYear; Committed = true;
                return Task.CompletedTask;
            }
            public Task<int?> GetActiveTrialDaysAsync() => Task.FromResult<int?>(30);
            public Task<TbUsers?> GetUserBySchoolIdAsync(string schoolId, bool track = false) => Task.FromResult<TbUsers?>(null);
            public Task<int?> GetStatusIdByNameAsync(string statusName, string statusType) => Task.FromResult<int?>(statusName == "Active" ? 1 : 2);
            public Task<SchoolCounts?> GetSchoolCountsAsync(string schoolId, CancellationToken ct, long? academicYearId = null) => Task.FromResult<SchoolCounts?>(new SchoolCounts(0, 0, 0, 0));
            public Task<bool> IsPlatformSchoolAsync(string schoolId, CancellationToken ct = default) => Task.FromResult(false);
            public Task<List<string>> FindUnusableSelectionsAsync(SchoolSelections selections, CancellationToken ct = default) => Task.FromResult(new List<string>());
            public Task<int> SaveChangesAsync() => Task.FromResult(0);
        }

        private static (SchoolRegistrationService Svc, FakeRegRepo Repo) Reg(bool throwOnAdd = false)
        {
            var repo = new FakeRegRepo { ThrowOnAdd = throwOnAdd };
            var svc = new SchoolRegistrationService(repo, Fake.Of<IFileStorageService>(), Fake.Of<IEmailService>(), new ConfigurationBuilder().Build(), new PartnerSchoolCache(new MemoryCache(new MemoryCacheOptions())), NullLogger<SchoolRegistrationService>.Instance);
            return (svc, repo);
        }

        private static CreateSchoolRequest NewSchool(CurrentAcademicYearRequest? year) => new()
        {
            SchoolCode = "12345678901", SchoolName = "Year School", SchoolShortName = "YRS", CurrentAcademicYear = year,
            Contacts = new() { new SchoolContactRequest { ContactType = "Principal", ContactName = "P", MobileNumber = "9876500003", Email = "p@example.com", IsPrimary = true } },
        };

        [Fact]
        public async Task Register_HandsTheRepositoryTheSchoolAndItsCurrentYear_InOneCall()
        {
            var (svc, repo) = Reg();
            var r = await svc.RegisterSchoolAsync(NewSchool(Year(Today.Year)));
            Assert.True(r.Status, r.Message);
            var data = (SchoolRegistrationResponse)r.Data!;
            Assert.NotNull(repo.AddedSchool);
            Assert.NotNull(repo.AddedYear);
            Assert.Equal(repo.AddedSchool!.SchoolId, repo.AddedYear!.SchoolId);           // the school id is generated by the server; the year belongs to THAT school
            Assert.True(repo.AddedYear.IsCurrent);
            Assert.Equal(1, repo.AddedYear.StatusId);                                      // Active, resolved by name
            Assert.Equal($"{Today.Year}-{(Today.Year + 1) % 100:D2}", repo.AddedYear.YearName);
            Assert.Equal(new DateOnly(Today.Year, 4, 1), repo.AddedYear.StartDate);
            Assert.Equal(new DateOnly(Today.Year + 1, 3, 31), repo.AddedYear.EndDate);
            Assert.Equal(repo.AddedYear.YearName, data.AcademicYearName);
        }

        [Fact]
        public async Task Register_WithTodayOutsideTheYear_SucceedsAndCarriesTheWarning()
        {
            var (svc, repo) = Reg();
            var r = await svc.RegisterSchoolAsync(NewSchool(Year(Today.Year + 1)));
            Assert.True(r.Status, r.Message);
            Assert.NotNull(repo.AddedYear);
            Assert.Single(((SchoolRegistrationResponse)r.Data!).Warnings);
        }

        [Fact]
        public async Task Register_WithABadOrMissingYear_Is400_AndNothingIsSaved()
        {
            foreach (var bad in new CurrentAcademicYearRequest?[] { null, new() { StartYear = null }, Year(Today.Year + 5), Year(Today.Year, Today, Today.AddDays(30)) })
            {
                var (svc, repo) = Reg();
                var r = await svc.RegisterSchoolAsync(NewSchool(bad));
                Assert.Equal(400, r.StatusCode);
                Assert.False(repo.Committed);
                Assert.Null(repo.AddedSchool);
            }
        }

        [Fact]
        public async Task Register_WhenTheSaveFails_ReturnsAnErrorAndKeepsNothing()
        {
            var (svc, repo) = Reg(throwOnAdd: true);
            var r = await svc.RegisterSchoolAsync(NewSchool(Year()));
            Assert.Equal(500, r.StatusCode);
            Assert.False(repo.Committed);
        }

        // ------------------------------------------------------------------------------------------ registration against a real database
        private static SchoolRegistrationService RealReg(TaxDb db) =>
            new(new SchoolRegistrationRepository(db.Ctx()), Fake.Of<IFileStorageService>(), Fake.Of<IEmailService>(), new ConfigurationBuilder().Build(), new PartnerSchoolCache(new MemoryCache(new MemoryCacheOptions())), NullLogger<SchoolRegistrationService>.Instance);

        [DbFact]
        public async Task Database_ARegisteredSchoolHasExactlyOneCurrentActiveYear_WithTheServersName()
        {
            using var db = new TaxDb();
            var r = await RealReg(db).RegisterSchoolAsync(NewSchool(Year(Today.Year)));
            Assert.True(r.Status, r.Message);
            var id = db.Scalar<string>("select school_id from tb_schools where school_code = '12345678901'");
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_academic_years where school_id = '{id}'"));
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_academic_years where school_id = '{id}' and is_current"));
            Assert.Equal($"{Today.Year}-{(Today.Year + 1) % 100:D2}", db.Scalar<string>($"select year_name from tb_academic_years where school_id = '{id}'"));
            Assert.Equal("Active", db.Scalar<string>($"select s.sname from tb_academic_years y join lut_status s on s.sid = y.status_id where y.school_id = '{id}'"));
        }

        [DbFact]
        public async Task Database_IfTheYearCannotBeSaved_NoSchoolNoLoginNoSubscriptionIsKept()
        {
            using var db = new TaxDb();
            db.Exec("create function pg_temp_never_year() returns trigger language plpgsql as $$ begin raise exception 'no year'; end $$");
            db.Exec("create trigger trg_never_year before insert on tb_academic_years for each row execute function pg_temp_never_year()");
            var schools = db.Scalar<long>("select count(*) from tb_schools");
            var users = db.Scalar<long>("select count(*) from tb_users");
            var subs = db.Scalar<long>("select count(*) from tb_school_subscriptions");

            var r = await RealReg(db).RegisterSchoolAsync(NewSchool(Year()));
            Assert.Equal(500, r.StatusCode);
            Assert.Equal(schools, db.Scalar<long>("select count(*) from tb_schools"));
            Assert.Equal(users, db.Scalar<long>("select count(*) from tb_users"));
            Assert.Equal(subs, db.Scalar<long>("select count(*) from tb_school_subscriptions"));
            Assert.Equal(0, db.Scalar<long>("select count(*) from tb_schools where school_code = '12345678901'"));
        }

        [DbFact]
        public async Task Database_ARegisteredSchoolCanOfferItsFirstClass_InThatYearImmediately()
        {
            using var db = new TaxDb();
            Assert.True((await RealReg(db).RegisterSchoolAsync(NewSchool(Year(Today.Year)))).Status);
            var id = db.Scalar<string>("select school_id from tb_schools where school_code = '12345678901'");
            var yearId = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id = '{id}'");
            var c = db.Ctx();
            var classSvc = new ClassService(new ClassRepository(c), NullLogger<ClassService>.Instance);
            var made = await classSvc.CreateAsync(id, new CreateClassRequest { AcademicYearId = db.CurrentYear(id), ClassName = "Class 1", SequenceOrder = 1 });
            Assert.True(made.Status, made.Message);
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_academic_year_classes where school_id = '{id}' and academic_year_id = {yearId}"));
        }

        // ------------------------------------------------------------------------------------------ setup routes never default to the current year
        private static ClassSubjectService ClassSubjects(out Fake.Proxy calls)
        {
            var repo = Fake.Of<IClassSubjectRepository>(new()
            {
                ["GetClassAsync"] = new TbClasses { ClassId = 3, SchoolId = "SCH1" },
                ["CountSubjectsAsync"] = 1,
            });
            calls = (Fake.Proxy)(object)repo;
            return new ClassSubjectService(repo, Fake.Of<ISubjectSetupService>(), NullLogger<ClassSubjectService>.Instance);
        }

        [Fact]
        public async Task Route_GET_ClassSubjects_WithoutAYear_Is400_AndNeverLooksForTheCurrentYear()
        {
            var svc = ClassSubjects(out var calls);
            var r = await svc.GetByClassAsync("SCH1", 3, null);
            Assert.Equal(400, r.StatusCode);
            Assert.Equal(ClassSubjectService.YearRequiredMessage, r.Message);
            Assert.DoesNotContain("GetCurrentYearAsync", calls.Calls);
            Assert.DoesNotContain("GetByClassAsync", calls.Calls);
        }

        [Fact]
        public async Task Route_POST_ClassSubjects_WithoutAYear_Is400_AndNothingIsWritten()
        {
            var svc = ClassSubjects(out var calls);
            var r = await svc.CreateAsync("SCH1", new CreateClassSubjectRequest { ClassId = 3, SubjectId = 9 });
            Assert.Equal(400, r.StatusCode);
            Assert.Equal(ClassSubjectService.YearRequiredMessage, r.Message);
            Assert.DoesNotContain("GetCurrentYearAsync", calls.Calls);
            Assert.DoesNotContain("ExistsAsync", calls.Calls);
        }

        [Fact]
        public async Task Route_POST_ClassSubjects_Bulk_WithoutAYear_Is400_AndNothingIsWritten()
        {
            var setup = Fake.Of<ISubjectSetupService>();
            var repo = Fake.Of<IClassSubjectRepository>(new() { ["GetClassAsync"] = new TbClasses { ClassId = 3, SchoolId = "SCH1" }, ["CountSubjectsAsync"] = 1 });
            var svc = new ClassSubjectService(repo, setup, NullLogger<ClassSubjectService>.Instance);
            var r = await svc.BulkSetAsync("SCH1", new BulkSetClassSubjectsRequest { ClassId = 3, SubjectIds = new() { 9 } });
            Assert.Equal(400, r.StatusCode);
            Assert.Equal(ClassSubjectService.YearRequiredMessage, r.Message);
            Assert.DoesNotContain("GetCurrentYearAsync", ((Fake.Proxy)(object)repo).Calls);
            Assert.DoesNotContain("SaveAsync", ((Fake.Proxy)(object)setup).Calls);                  // the save never ran, so no year was touched
        }

        [Fact]
        public async Task Route_ClassSubjects_WithAYear_StillWorksForThatYearOnly()
        {
            var repo = Fake.Of<IClassSubjectRepository>(new()
            {
                ["GetClassAsync"] = new TbClasses { ClassId = 3, SchoolId = "SCH1" },
                ["GetYearAsync"] = new TbAcademicYears { AcademicYearId = 77, SchoolId = "SCH1", YearName = "2027-28" },
                ["GetByClassAsync"] = new List<ClassSubjectWithNames>(),
            });
            var svc = new ClassSubjectService(repo, Fake.Of<ISubjectSetupService>(), NullLogger<ClassSubjectService>.Instance);
            var r = await svc.GetByClassAsync("SCH1", 3, 77);
            Assert.Equal(200, r.StatusCode);
            var calls = ((Fake.Proxy)(object)repo).Calls;
            Assert.Contains("GetYearAsync", calls);
            Assert.DoesNotContain("GetCurrentYearAsync", calls);
        }

        private static (TimetableVersionService Svc, Fake.Proxy Calls) Versions()
        {
            var repo = Fake.Of<ITimetableRepository>(new() { ["GetStatusIdByNameAsync"] = (int?)1 });
            return (new TimetableVersionService(repo, NullLogger<TimetableVersionService>.Instance), (Fake.Proxy)(object)repo);
        }

        [Fact]
        public async Task Route_GET_Timetables_WithoutAYear_Is400_AndNeverLooksForTheYearThatCoversToday()
        {
            var (svc, calls) = Versions();
            var r = await svc.ListAsync("SCH1", null, 5, default);
            Assert.Equal(400, r.StatusCode);
            Assert.Contains("academicYearId is required", r.Message);
            Assert.DoesNotContain("GetYearContainingAsync", calls.Calls);
            Assert.DoesNotContain("ListTimetablesAsync", calls.Calls);
        }

        [Fact]
        public async Task Route_POST_Timetables_WithoutAYear_Is400_AndNothingIsCreated()
        {
            var (svc, calls) = Versions();
            var r = await svc.CreateAsync("SCH1", 1, new CreateTimetableRequest { SectionId = 5, TimetableName = "Term 1" }, default);
            Assert.Equal(400, r.StatusCode);
            Assert.DoesNotContain("GetYearContainingAsync", calls.Calls);
            Assert.DoesNotContain(calls.Calls, c => c.StartsWith("Add") || c.StartsWith("Save") || c.StartsWith("Insert"));
        }

        [Fact]
        public async Task Route_GET_Timetable_ClassGrid_WithoutAYear_Is400_AndNeverLooksForTheYearThatCoversToday()
        {
            var repo = Fake.Of<ITimetableRepository>(new() { ["GetStatusIdByNameAsync"] = (int?)1 });
            var svc = new TimetableService(repo, NullLogger<TimetableService>.Instance);
            var r = await svc.GetClassGridAsync("SCH1", 5, null, default);
            Assert.Equal(400, r.StatusCode);
            Assert.Contains("academicYearId is required", r.Message);
            var calls = ((Fake.Proxy)(object)repo).Calls;
            Assert.DoesNotContain("GetYearContainingAsync", calls);
            Assert.DoesNotContain("GetCurrentYearAsync", calls);
        }

        [Fact]
        public async Task Route_GET_ClassTeacher_Check_WithoutAYear_Is400_AndNeverLooksForTheCurrentYear()
        {
            var repo = Fake.Of<IClassTeacherRepository>();
            var svc = new ClassTeacherService(repo, NullLogger<ClassTeacherService>.Instance);
            foreach (long? none in new long?[] { null, 0 })
            {
                var r = await svc.CheckAsync("SCH1", 1, true, "E1", 5, none, default);
                Assert.Equal(400, r.StatusCode);
                Assert.Contains("academicYearId is required", r.Message);
            }
            Assert.DoesNotContain("GetCurrentYearAsync", ((Fake.Proxy)(object)repo).Calls);
        }
    }
}
