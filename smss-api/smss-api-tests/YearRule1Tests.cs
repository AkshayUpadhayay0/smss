using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// ONE year rule for student and guardian screens: the current year when enrolled in it, else the latest enrolled year with a banner; timetable and homework show only the banner.
    /// Student 179 (GHS001ST001) is enrolled in 2026-27 only. "Left behind" = the school's current year has moved to 2027-28.
    /// </summary>
    public class YearRule1Tests
    {
        private const string A = TaxDb.SchoolA, Student = "GHS001ST001";
        private const long User = 179, Y1 = TaxDb.YearA;
        private const string Banner = "Not enrolled in 2027-28 yet; showing 2026-27.";

        private static void MoveSchoolOn(TaxDb db)
        {
            db.Exec($"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values ('{A}', '2027-28', '2027-04-01', '2028-03-31', false, 1)");
            db.Exec($"update tb_academic_years set is_current=false where school_id='{A}'");
            db.Exec($"update tb_academic_years set is_current=true where school_id='{A}' and year_name='2027-28'");
        }

        private static StudentAccessService Access(TaxDb db)
        {
            var c = db.Ctx();
            return new StudentAccessService(new ParentAccountRepository(c), new StudentRepository(c), new GuardianRepository(c));
        }

        private static StudentEnrollmentRow Row(long id, int start, bool current) => new(id, null, 1, id, $"{start}-{(start + 1) % 100}", new DateOnly(start, 4, 1), current, "C", "S");

        [Fact]
        public void The_current_year_wins_then_the_latest_enrolled_year()
        {
            var ahead = StudentYearRule.Describe(new[] { Row(1, 2026, true), Row(2, 2027, false) }, "2026-27");
            Assert.Equal("2026-27", ahead.AcademicYearName);          // promoted ahead: still the year being attended
            Assert.True(ahead.IsCurrent);
            Assert.Null(ahead.Message);

            var behind = StudentYearRule.Describe(new[] { Row(1, 2025, false), Row(2, 2026, false) }, "2027-28");
            Assert.Equal("2026-27", behind.AcademicYearName);
            Assert.False(behind.IsCurrent);
            Assert.Equal(Banner, behind.Message);

            var none = StudentYearRule.Describe(Array.Empty<StudentEnrollmentRow>(), "2027-28");
            Assert.Null(none.AcademicYearId);
            Assert.Equal("Not enrolled in a class yet.", none.Message);
        }

        [DbFact]
        public async Task The_access_service_answers_the_year_for_a_student()
        {
            using var db = new TaxDb();
            var now = await Access(db).YearAsync(A, Student, default);
            Assert.True(now.IsCurrent); Assert.Equal("2026-27", now.AcademicYearName); Assert.Null(now.Message);

            MoveSchoolOn(db);
            var later = await Access(db).YearAsync(A, Student, default);
            Assert.False(later.IsCurrent); Assert.Equal("2026-27", later.AcademicYearName); Assert.Equal("2027-28", later.CurrentYearName); Assert.Equal(Banner, later.Message);
        }

        [DbFact]
        public async Task Homework_shows_the_message_instead_of_old_work()
        {
            using var db = new TaxDb(); MoveSchoolOn(db);
            var svc = new HomeworkService(new HomeworkRepository(db.Ctx()), Fake.Of<ITimetableService>(), Fake.Of<IFileStorageService>(), NullLogger<HomeworkService>.Instance, Access(db));
            var r = await svc.GetForStudentAsync(A, Student, null, null, default);
            Assert.Equal(200, r.StatusCode);
            Assert.Empty(r.Data!);
            Assert.Equal(Banner, r.Message);
        }

        [DbFact]
        public async Task Timetable_answers_the_message_instead_of_an_old_grid()
        {
            using var db = new TaxDb(); MoveSchoolOn(db);
            var repo = new TimetableRepository(db.Ctx());
            var svc = new TimetableService(repo, NullLogger<TimetableService>.Instance, new TimetableVersionService(repo, NullLogger<TimetableVersionService>.Instance), Access(db));
            var r = await svc.GetStudentGridAsync(A, Student, default);
            Assert.Equal(404, r.StatusCode);
            Assert.Equal(Banner, r.Message);
        }

        [DbFact]
        public async Task Marks_are_those_of_the_year_shown()
        {
            using var db = new TaxDb(); MoveSchoolOn(db);
            var svc = new AssessmentService(new AssessmentRepository(db.Ctx()), Fake.Of<ITimetableService>(), NullLogger<AssessmentService>.Instance, Access(db));
            var r = await svc.GetStudentMyAsync(A, new AssessmentCaller(User, false, false, true), null, null, default);
            Assert.True(r.Status, r.Message);   // the earlier year is read (it may hold no tests), never an error
        }

        [DbFact]
        public async Task Own_attendance_covers_the_year_shown()
        {
            using var db = new TaxDb(); MoveSchoolOn(db);
            var start = db.Scalar<DateTime>($"select start_date::timestamp from tb_academic_years where academic_year_id={Y1}");
            var svc = new AttendanceService(new AttendanceRepository(db.Ctx()), Fake.Of<IClassTeacherService>(), NullLogger<AttendanceService>.Instance, Access(db));
            var r = await svc.GetOwnYearAsync(A, User, default);
            Assert.True(r.Status, r.Message);
            Assert.Equal(DateOnly.FromDateTime(start), r.Data!.From);
        }

        [DbFact]
        public async Task School_profile_counts_follow_the_year_asked_for_and_name_it()
        {
            using var db = new TaxDb(); MoveSchoolOn(db);
            var repo = new SchoolRegistrationRepository(db.Ctx());
            var employees = db.Scalar<int>($"select count(*) from tb_employees where school_id='{A}' and status_id=1");

            var current = (await repo.GetSchoolCountsAsync(A, default))!;          // 2027-28: nothing enrolled or offered yet
            Assert.Equal("2027-28", current.AcademicYearName);
            Assert.Equal((0, 0, 0), (current.Students, current.Classes, current.Sections));
            Assert.Equal(employees, current.Employees);

            var past = (await repo.GetSchoolCountsAsync(A, default, Y1))!;
            Assert.Equal("2026-27", past.AcademicYearName);
            Assert.Equal(await new SchoolDashboardRepository(db.Ctx()).EnrolledStudentsAsync(A, Y1, default), past.Students);
            Assert.True(past.Students > 0 && past.Classes > 0 && past.Sections > 0);
            Assert.Equal(employees, past.Employees);

            var other = db.Scalar<long>($"select min(academic_year_id) from tb_academic_years where school_id='{TaxDb.SchoolB}'");
            Assert.Null(await repo.GetSchoolCountsAsync(A, default, other));        // another school's year
        }

        [DbFact]
        public async Task The_parent_screens_name_the_year_and_carry_the_banner()
        {
            using var db = new TaxDb();
            var user = db.Scalar<long>($"insert into tb_users (school_id, user_type, org_user_id, display_name, status_id, is_first_login, password_hash) values ('{A}', 'Guardian', 'YR1GD001', 'Parent', 1, false, 'x') returning user_id");
            var g = db.Scalar<long>($"insert into tb_guardians (school_id, first_name, relationship, mobile_number, status_id, user_id) values ('{A}', 'Parent', 'MOTHER', '9876543210', 1, {user}) returning guardian_id");
            db.Exec($"delete from tb_student_guardians where student_id='{Student}'");
            db.Exec($"insert into tb_student_guardians (student_id, guardian_id, relationship, is_primary, portal_access) values ('{Student}', {g}, 'MOTHER', true, true)");
            MoveSchoolOn(db);

            var c = db.Ctx();
            var schedule = new List<ScheduleSchemeDto>();
            long? askedYear = null;
            var family = new FamilyService(Access(db), new ParentAccountRepository(c), new StudentRepository(c), new GuardianRepository(c), Fake.Of<IStudentService>(), Fake.Of<IAttendanceService>(),
                Fake.Of<IHomeworkService>(), Fake.Of<ITimetableService>(), Fake.Of<IReportResultService>(),
                Fake.Of<IReportScheduleService>(new() { ["GetAsync"] = (Func<object?[], object?>)(a => { askedYear = (long?)a[1]; return Fake.Ok(schedule); }) }),
                Fake.Of<IStudentMyFeesService>(), Fake.Of<IFeePaymentService>(), Fake.Of<IStudentLeaveService>(), Fake.Of<IStudentPhotoService>(), Fake.Of<INoticeService>(), Fake.Of<ISchoolEventService>(),
                NullLogger<FamilyService>.Instance);
            var caller = new AccessCaller(A, user, false, true, g);

            var card = Assert.Single((await family.ListChildrenAsync(caller, default)).Data!.Children);
            Assert.Equal("2026-27", card.AcademicYearName);
            Assert.Equal(Banner, card.YearNotice);

            Assert.Equal(200, (await family.ExamScheduleAsync(caller, Student, default)).StatusCode);
            Assert.Equal(Y1, askedYear);   // the exam schedule of the year shown
        }
    }
}
