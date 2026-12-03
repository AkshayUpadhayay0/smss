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
    /// Adding a class, a section, or importing the catalogue classes offers them in the year being set up (the viewed year), never in an implied "current year".
    /// The year is required, must be the school's, and must be open.
    /// </summary>
    public class YearScopedCreateTests
    {
        // ------------------------------------------------------------------------------------------ unit: the three routes refuse a missing, foreign or closed year before writing anything
        private static TbAcademicYears Year(long id, bool closed = false) => new() { AcademicYearId = id, SchoolId = "SCH1", YearName = "2027-28", ClosedAt = closed ? DateTime.UtcNow : null };

        private static (ClassService Svc, Fake.Proxy Calls) Classes(TbAcademicYears? year)
        {
            var repo = Fake.Of<IClassRepository>(new() { ["GetYearAsync"] = year, ["GetStatusIdByNameAsync"] = (int?)1, ["ExistsAsync"] = false });
            return (new ClassService(repo, NullLogger<ClassService>.Instance), (Fake.Proxy)(object)repo);
        }
        private static (SectionService Svc, Fake.Proxy Calls) Sections(TbAcademicYears? year, bool classOffered = true)
        {
            var repo = Fake.Of<ISectionRepository>(new()
            {
                ["GetClassAsync"] = new TbClasses { ClassId = 3, SchoolId = "SCH1", ClassName = "Class 3" }, ["GetYearAsync"] = year, ["IsClassOfferedAsync"] = classOffered,
                ["GetStatusIdByNameAsync"] = (int?)1, ["ExistsAsync"] = false,
            });
            return (new SectionService(repo, NullLogger<SectionService>.Instance), (Fake.Proxy)(object)repo);
        }
        private static (MasterImportService Svc, Fake.Proxy Calls) Import(TbAcademicYears? year)
        {
            var repo = Fake.Of<IMasterImportRepository>(new() { ["GetYearAsync"] = year, ["GetActiveStatusIdAsync"] = (int?)1 });
            return (new MasterImportService(repo, NullLogger<MasterImportService>.Instance), (Fake.Proxy)(object)repo);
        }
        private static void NothingWritten(Fake.Proxy p) =>
            Assert.DoesNotContain(p.Calls, c => c.StartsWith("Add") || c.StartsWith("Offer") || c.StartsWith("Save") || c.StartsWith("Begin") || c.StartsWith("Link"));

        [Fact]
        public async Task Route_POST_Classes_WithoutAYear_Is400_AndNothingIsCreated()
        {
            var (svc, calls) = Classes(Year(7));
            var r = await svc.CreateAsync("SCH1", new CreateClassRequest { ClassName = "Class 1", SequenceOrder = 1 });
            Assert.Equal(400, r.StatusCode);
            Assert.Equal("academicYearId is required.", r.Message);
            NothingWritten(calls);
            Assert.DoesNotContain("GetCurrentYearAsync", calls.Calls);
        }

        [Fact]
        public async Task Route_POST_Classes_WithAnUnknownOrForeignYear_Is400_AndWithAClosedYear_409_AndNothingIsCreated()
        {
            var (svc, calls) = Classes(null);   // the repository finds no such year in THIS school
            Assert.Equal(400, (await svc.CreateAsync("SCH1", new CreateClassRequest { AcademicYearId = 99, ClassName = "Class 1", SequenceOrder = 1 })).StatusCode);
            NothingWritten(calls);
            var (closed, calls2) = Classes(Year(7, closed: true));
            var r = await closed.CreateAsync("SCH1", new CreateClassRequest { AcademicYearId = 7, ClassName = "Class 1", SequenceOrder = 1 });
            Assert.Equal(409, r.StatusCode);
            Assert.Equal(ClosedYear.Message, r.Message);
            NothingWritten(calls2);
        }

        [Fact]
        public async Task Route_POST_Sections_WithoutAYear_Is400_ForeignIs400_ClosedIs409_AClassNotOfferedThereIs409_AndNothingIsCreated()
        {
            var (a, ca) = Sections(Year(7));
            var r = await a.CreateAsync("SCH1", new CreateSectionRequest { ClassId = 3, SectionName = "A" });
            Assert.Equal(400, r.StatusCode);
            Assert.Equal("academicYearId is required.", r.Message);
            NothingWritten(ca);

            var (b, cb) = Sections(null);
            Assert.Equal(400, (await b.CreateAsync("SCH1", new CreateSectionRequest { AcademicYearId = 99, ClassId = 3, SectionName = "A" })).StatusCode);
            NothingWritten(cb);

            var (c, cc) = Sections(Year(7, closed: true));
            Assert.Equal(409, (await c.CreateAsync("SCH1", new CreateSectionRequest { AcademicYearId = 7, ClassId = 3, SectionName = "A" })).StatusCode);
            NothingWritten(cc);

            var (d, cd) = Sections(Year(7), classOffered: false);
            var notOffered = await d.CreateAsync("SCH1", new CreateSectionRequest { AcademicYearId = 7, ClassId = 3, SectionName = "A" });
            Assert.Equal(409, notOffered.StatusCode);
            Assert.Contains("not offered in 2027-28", notOffered.Message);
            NothingWritten(cd);
        }

        [Fact]
        public async Task Route_POST_MasterImport_WithClassesButNoYear_Is400_ForeignIs400_ClosedIs409_AndNothingIsCreated()
        {
            var req = () => new ImportMastersRequest { Classes = { "Class 1" } };
            var (a, ca) = Import(Year(7));
            var r = await a.ImportAsync("SCH1", req(), default);
            Assert.Equal(400, r.StatusCode);
            Assert.Equal("academicYearId is required.", r.Message);
            NothingWritten(ca);

            var (b, cb) = Import(null);
            var foreign = req(); foreign.AcademicYearId = 99;
            Assert.Equal(400, (await b.ImportAsync("SCH1", foreign, default)).StatusCode);
            NothingWritten(cb);

            var (c, cc) = Import(Year(7, closed: true));
            var closed = req(); closed.AcademicYearId = 7;
            Assert.Equal(409, (await c.ImportAsync("SCH1", closed, default)).StatusCode);
            NothingWritten(cc);
        }

        // ------------------------------------------------------------------------------------------ against a real database
        private static SchoolRegistrationService RealReg(TaxDb db) =>
            new(new SchoolRegistrationRepository(db.Ctx()), Fake.Of<IFileStorageService>(), Fake.Of<IEmailService>(), new ConfigurationBuilder().Build(), new PartnerSchoolCache(new MemoryCache(new MemoryCacheOptions())), NullLogger<SchoolRegistrationService>.Instance);
        private static ClassService ClassSvc(TaxDb db) => new(new ClassRepository(db.Ctx()), NullLogger<ClassService>.Instance);
        private static SectionService SectionSvc(TaxDb db) => new(new SectionRepository(db.Ctx()), NullLogger<SectionService>.Instance);
        private static MasterImportService ImportSvc(TaxDb db) => new(new MasterImportRepository(db.Ctx()), NullLogger<MasterImportService>.Instance);
        private static AcademicYearService YearSvc(TaxDb db) => new(new AcademicYearRepository(db.Ctx()), NullLogger<AcademicYearService>.Instance);

        /// <summary>A freshly registered school (current year = this year) plus a second, later year that is open.</summary>
        private static async Task<(string School, long Current, long Next)> Two(TaxDb db, string code)
        {
            var reg = await RealReg(db).RegisterSchoolAsync(new CreateSchoolRequest
            {
                SchoolCode = code, SchoolName = "Year test " + code, SchoolShortName = "YT",
                CurrentAcademicYear = new CurrentAcademicYearRequest { StartYear = SchoolClock.Today().Year },
                Contacts = new() { new SchoolContactRequest { ContactType = "Principal", ContactName = "P", MobileNumber = "9876500003", Email = "p@example.com", IsPrimary = true } },
            });
            Assert.True(reg.Status, reg.Message);
            var school = db.Scalar<string>($"select school_id from tb_schools where school_code = '{code}'");
            var cur = db.CurrentYear(school);
            var start = DateOnly.Parse(db.Scalar<string>($"select end_date::text from tb_academic_years where academic_year_id = {cur}")).AddDays(1);
            var made = await YearSvc(db).CreateAsync(school, new CreateAcademicYearRequest { YearName = AcademicYearRules.NameFor(start, start.AddYears(1).AddDays(-1))!, StartDate = start, EndDate = start.AddYears(1).AddDays(-1) });
            Assert.True(made.Status, made.Message);
            return (school, cur, ((AcademicYearResponse)made.Data!).AcademicYearId);
        }

        private static long Offered(TaxDb db, string school, long year) => db.Scalar<long>($"select count(*) from tb_academic_year_classes where school_id = '{school}' and academic_year_id = {year}");
        private static long OfferedSections(TaxDb db, string school, long year) => db.Scalar<long>($"select count(*) from tb_academic_year_sections where school_id = '{school}' and academic_year_id = {year}");

        [DbFact]
        public async Task Database_AClassAddedWhileViewingAnotherYear_IsOfferedThere_AndNotInTheCurrentYear()
        {
            using var db = new TaxDb();
            var (school, cur, next) = await Two(db, "98765432101");
            var made = await ClassSvc(db).CreateAsync(school, new CreateClassRequest { AcademicYearId = next, ClassName = "Class 1", SequenceOrder = 1 });
            Assert.True(made.Status, made.Message);
            var classId = ((ClassResponse)made.Data!).ClassId;
            Assert.Equal(1, db.Scalar<long>($"select count(*) from tb_academic_year_classes where school_id = '{school}' and academic_year_id = {next} and class_id = {classId}"));
            Assert.Equal(0, Offered(db, school, cur));            // the current year did NOT get it
            // and it shows in the viewed year's list only
            var inNext = ((List<ClassResponse>)(await ClassSvc(db).GetAllAsync(school, next)).Data!).Select(c => c.ClassId);
            var inCur = ((List<ClassResponse>)(await ClassSvc(db).GetAllAsync(school, cur)).Data!).Select(c => c.ClassId);
            var all = ((List<ClassResponse>)(await ClassSvc(db).GetAllAsync(school, null)).Data!).Select(c => c.ClassId);
            Assert.Contains(classId, inNext);
            Assert.DoesNotContain(classId, inCur);
            Assert.Contains(classId, all);                        // the master list ("All classes") still has it
        }

        [DbFact]
        public async Task Database_AClosedYearAndAnotherSchoolsYear_CreateNothing()
        {
            using var db = new TaxDb();
            var (school, cur, next) = await Two(db, "98765432102");
            var other = await Two(db, "98765432103");
            var close = await YearSvc(db).CloseAsync(school, next, TaxDb.UserA, new CloseAcademicYearRequest());
            Assert.True(close.Status, close.Message);

            var classesBefore = db.Scalar<long>($"select count(*) from tb_classes where school_id = '{school}'");
            Assert.Equal(409, (await ClassSvc(db).CreateAsync(school, new CreateClassRequest { AcademicYearId = next, ClassName = "Class 1", SequenceOrder = 1 })).StatusCode);        // closed
            Assert.Equal(400, (await ClassSvc(db).CreateAsync(school, new CreateClassRequest { AcademicYearId = other.Current, ClassName = "Class 1", SequenceOrder = 1 })).StatusCode);   // another school's year
            Assert.Equal(classesBefore, db.Scalar<long>($"select count(*) from tb_classes where school_id = '{school}'"));
            Assert.Equal(0, db.Scalar<long>($"select count(*) from tb_academic_year_classes where school_id = '{other.School}'"));
            Assert.Equal(0, Offered(db, school, next));
        }

        [DbFact]
        public async Task Database_ASectionIsOfferedInTheViewedYear_OnlyWhereItsClassIsOffered()
        {
            using var db = new TaxDb();
            var (school, cur, next) = await Two(db, "98765432104");
            var classId = ((ClassResponse)(await ClassSvc(db).CreateAsync(school, new CreateClassRequest { AcademicYearId = cur, ClassName = "Class 1", SequenceOrder = 1 })).Data!).ClassId;

            // the class is offered in the current year only: adding a section while viewing the next year is refused and creates nothing
            var refused = await SectionSvc(db).CreateAsync(school, new CreateSectionRequest { AcademicYearId = next, ClassId = classId, SectionName = "A" });
            Assert.Equal(409, refused.StatusCode);
            Assert.Equal(0, db.Scalar<long>($"select count(*) from tb_sections where school_id = '{school}'"));

            var ok = await SectionSvc(db).CreateAsync(school, new CreateSectionRequest { AcademicYearId = cur, ClassId = classId, SectionName = "A" });
            Assert.True(ok.Status, ok.Message);
            Assert.Equal(1, OfferedSections(db, school, cur));
            Assert.Equal(0, OfferedSections(db, school, next));
        }

        [DbFact]
        public async Task Database_ImportMastersOffersTheClassesAndTheirSectionsInTheViewedYear_AndSubjectsNeedNoYear()
        {
            using var db = new TaxDb();
            var (school, cur, next) = await Two(db, "98765432105");
            var r = await ImportSvc(db).ImportAsync(school, new ImportMastersRequest { AcademicYearId = next, Classes = { "Class 1", "Class 2" } }, default);
            Assert.True(r.Status, r.Message);
            Assert.Equal(2, Offered(db, school, next));
            Assert.Equal(2, OfferedSections(db, school, next));      // section "A" of each
            Assert.Equal(0, Offered(db, school, cur));                // not the current year

            // classes without a year are refused; a subjects-only import needs no year
            Assert.Equal(400, (await ImportSvc(db).ImportAsync(school, new ImportMastersRequest { Classes = { "Class 3" } }, default)).StatusCode);
            Assert.Equal(0, db.Scalar<long>($"select count(*) from tb_classes where school_id = '{school}' and class_name = 'Class 3'"));
            var subjects = await ImportSvc(db).ImportAsync(school, new ImportMastersRequest { Subjects = { "English" } }, default);
            Assert.True(subjects.Status, subjects.Message);

            // closed year: nothing
            Assert.True((await YearSvc(db).CloseAsync(school, next, TaxDb.UserA, new CloseAcademicYearRequest())).Status);
            var closed = await ImportSvc(db).ImportAsync(school, new ImportMastersRequest { AcademicYearId = next, Classes = { "Class 4" } }, default);
            Assert.Equal(409, closed.StatusCode);
            Assert.Equal(0, db.Scalar<long>($"select count(*) from tb_classes where school_id = '{school}' and class_name = 'Class 4'"));
        }
    }
}
