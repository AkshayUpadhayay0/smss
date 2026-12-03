using Microsoft.Extensions.Logging.Abstractions;
using smss_api_db_layer.repository;
using smss_api_service_layer.helper;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// The two wrong-year leaks the empty-year sweep found: the dashboards showed today's attendance while viewing a year that does not contain today, and the exam schedule asked without a year
    /// listed every year's schemes. [DbFact]: needs SMSS_TEST_PG and the template.
    /// </summary>
    public class EmptyYearSweepTests
    {
        private const string Active = "(select sid from lut_status where sname='Active' and stype='general status')";

        /// <summary>A year that contains today (with one attendance mark today and one report scheme) and a later, empty year.</summary>
        private static (long Now, long Next) Build(TaxDb db, string id)
        {
            var today = SchoolClock.Today();
            string D(DateOnly d) => d.ToString("yyyy-MM-dd");
            db.Exec($"insert into tb_schools (school_id, school_code, school_name, school_status_id) values ('{id}', '{id}-C', 'Sweep {id}', {Active})");
            db.Exec($@"insert into tb_academic_years (school_id, year_name, start_date, end_date, is_current, status_id) values
                       ('{id}', 'Now', '{D(today.AddDays(-100))}', '{D(today.AddDays(100))}', true, {Active}), ('{id}', 'Next', '{D(today.AddDays(101))}', '{D(today.AddDays(400))}', false, {Active})");
            var now = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id='{id}' and year_name='Now'");
            var next = db.Scalar<long>($"select academic_year_id from tb_academic_years where school_id='{id}' and year_name='Next'");
            var classes = new ClassService(new ClassRepository(db.Ctx()), NullLogger<ClassService>.Instance);
            var sections = new SectionService(new SectionRepository(db.Ctx()), NullLogger<SectionService>.Instance);
            var cls = ((smss_api_service_layer.dto.ClassResponse)classes.CreateAsync(id, new() { AcademicYearId = now, ClassName = "Class 1", SequenceOrder = 1 }).Result.Data!).ClassId;
            var sec = ((smss_api_service_layer.dto.SectionResponse)sections.CreateAsync(id, new() { AcademicYearId = now, ClassId = cls, SectionName = "A" }).Result.Data!).SectionId;
            var stu = id[^5..] + "S1";
            db.Exec($@"insert into tb_students (student_id, school_id, admission_number, first_name, last_name, date_of_birth, admission_type_id, admission_date, status_id)
                       values ('{stu}', '{id}', '{stu}-N', 'Stu', 'One', '2015-01-01', (select min(admission_type_id) from lut_admission_type), '{D(today.AddDays(-50))}', {Active})");
            db.Exec($@"insert into tb_student_attendance (school_id, academic_year_id, section_id, class_id, student_id, attendance_date, attendance_status_id, marked_by)
                       values ('{id}', {now}, {sec}, {cls}, '{stu}', '{D(today)}', (select attendance_status_id from lut_attendance_status where status_code='PRESENT'), {TaxDb.UserA})");
            db.Exec($"insert into tb_report_schemes (school_id, academic_year_id, scheme_name, evaluation_mode, template_key, status_id) values ('{id}', {now}, 'Primary', 'MARKS', 'classic', {Active})");
            return (now, next);
        }

        [DbFact]
        public async Task The_school_admin_dashboard_shows_todays_attendance_only_for_the_year_that_contains_today()
        {
            using var db = new TaxDb();
            var (now, next) = Build(db, "ZZSW000001");
            var c = db.Ctx();
            var svc = new SchoolAdminDashboardService(new SchoolAdminDashboardRepository(c), new SchoolDashboardRepository(c), NullLogger<SchoolAdminDashboardService>.Instance);
            Assert.Equal(1, (await svc.GetAsync("ZZSW000001", default, null, now)).Data!.AttendanceMarkedToday);
            var empty = (await svc.GetAsync("ZZSW000001", default, null, next)).Data!;
            Assert.Equal((0, 0, 0), (empty.AttendanceMarkedToday, empty.AttendancePresentToday, empty.TotalStudents));
        }

        [DbFact]
        public async Task The_principal_dashboard_shows_no_attendance_of_another_year()
        {
            using var db = new TaxDb();
            var (now, next) = Build(db, "ZZSW000002");
            var c = db.Ctx();
            var svc = new PrincipalDashboardService(db.Reports(), Fake.Of<smss_api_service_layer.@interface.IEmployeeService>(), Fake.Of<smss_api_service_layer.@interface.IEmployeeLeaveService>(),
                Fake.Of<smss_api_service_layer.@interface.IAdmissionService>(), Fake.Of<smss_api_service_layer.@interface.IReportResultService>(), Fake.Of<smss_api_service_layer.@interface.ISchoolEventService>(),
                Fake.Of<smss_api_service_layer.@interface.INoticeService>(), new SchoolDashboardRepository(c), NullLogger<PrincipalDashboardService>.Instance);
            Assert.Equal(1, (await svc.GetSummaryAsync("ZZSW000002", TaxDb.UserA, now, default)).Data!.Stats.AttendanceMarkedToday);
            var empty = (await svc.GetSummaryAsync("ZZSW000002", TaxDb.UserA, next, default)).Data!;
            Assert.Equal(0, empty.Stats.AttendanceMarkedToday);
            Assert.All(empty.AttendanceTrend, p => Assert.Equal(0, p.Marked));
        }

        [DbFact]
        public async Task The_exam_schedule_without_a_year_is_the_current_years_only()
        {
            using var db = new TaxDb();
            var (now, next) = Build(db, "ZZSW000003");
            var svc = new ReportScheduleService(new ReportSetupRepository(db.Ctx()), NullLogger<ReportScheduleService>.Instance);
            Assert.Single((await svc.GetAsync("ZZSW000003", null, default)).Data!);
            db.Exec($"update tb_academic_years set is_current=false where academic_year_id={now}");
            db.Exec($"update tb_academic_years set is_current=true where academic_year_id={next}");
            var fresh = new ReportScheduleService(new ReportSetupRepository(db.Ctx()), NullLogger<ReportScheduleService>.Instance);
            Assert.Empty((await fresh.GetAsync("ZZSW000003", null, default)).Data!);
            Assert.Single((await fresh.GetAsync("ZZSW000003", now, default)).Data!);
        }
    }
}
