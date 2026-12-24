using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using smss_api.Controllers;
using smss_api.Helpers;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>Recent Admissions action: School Admin only, token school, locked with Students, limits (no database).</summary>
    public class SchoolAdminListsControllerTests
    {
        private static DashboardController Make(System.Security.Claims.ClaimsPrincipal user, out ISchoolAdminListsService lists, Action<string?, int>? seen = null)
        {
            lists = Fake.Of<ISchoolAdminListsService>(new()
            {
                ["GetRecentAdmissionsAsync"] = (Func<object?[], object?>)(a => { seen?.Invoke((string?)a[0], (int)a[1]!); return Fake.Ok(new List<SchoolAdminRecentAdmissionDto>()); }),
            });
            return Fake.WithUser(new DashboardController(Fake.Of<ISchoolAdminDashboardService>(), Fake.Of<ISchoolAdminTrendsService>(), Fake.Of<ISchoolAdminAlertsService>(), lists), user);
        }

        [Fact]
        public async Task School_Admin_gets_the_list_with_the_token_school_and_the_asked_take()
        {
            (string? School, int Take) seen = default;
            var c = Make(Fake.User("SCH-A", 1, "School Admin"), out _, (s, t) => seen = (s, t));
            Assert.Equal(200, Fake.Code(await c.RecentAdmissions(3, default)));
            Assert.Equal(("SCH-A", 3), seen);
        }

        [Fact]
        public async Task The_default_take_is_5()
        {
            var take = typeof(DashboardController).GetMethod(nameof(DashboardController.RecentAdmissions))!.GetParameters()[0];
            Assert.Equal(5, take.DefaultValue);
        }

        [Theory]
        [InlineData("Principal")] [InlineData("Accountant")] [InlineData("Teacher")] [InlineData("Admission Staff")] [InlineData("Student")]
        [InlineData("Guardian")] [InlineData("Driver")] [InlineData("Super Admin")]
        public async Task Every_other_role_gets_403_and_nothing_is_read(string role)
        {
            var c = Make(Fake.User("SCH-A", 1, role), out var lists);
            Assert.Equal(403, Fake.Code(await c.RecentAdmissions(5, default)));
            Assert.Empty(Fake.ProxyOf(lists).Calls);
        }

        [Fact]
        public void The_action_is_locked_with_Students()
        {
            var gate = typeof(DashboardController).GetMethod(nameof(DashboardController.RecentAdmissions))!.GetCustomAttributes(typeof(RequireFeatureAttribute), true).Cast<RequireFeatureAttribute>().Single();
            Assert.Equal(FeatureCodes.Students, gate.FeatureCode);
        }

        [Fact]
        public void The_response_carries_no_personal_fields()
        {
            Assert.Equal(new[] { "AdmissionId", "ApplicantName", "ApplicationDate", "ApplicationNumber", "AppliedClass", "Status" },
                typeof(SchoolAdminRecentAdmissionDto).GetProperties().Select(p => p.Name).OrderBy(n => n));
            Assert.DoesNotContain(typeof(SchoolAdminRecentAdmissionDto).GetProperties(), p => System.Text.RegularExpressions.Regex.IsMatch(p.Name, "phone|mobile|aadha|email|address|guardian|birth|salary|whatsapp|pincode", System.Text.RegularExpressions.RegexOptions.IgnoreCase));
        }
    }

    public class SchoolAdminListsServiceTests
    {
        private static (SchoolAdminListsService Svc, Fake.Proxy Repo) Make(object? rows)
        {
            var repo = Fake.Of<ISchoolAdminDashboardRepository>(new() { ["RecentAdmissionsAsync"] = rows });
            return (new SchoolAdminListsService(repo, NullLogger<SchoolAdminListsService>.Instance), Fake.ProxyOf(repo));
        }
        private static DashboardAdmissionRow Row(long id, string first = "Asha", string? mid = null, string? last = "Rao", string status = "APPLICATION_SUBMITTED") =>
            new(id, $"APP-{id}", first, mid, last, "Class 5", new DateOnly(2026, 12, 20), status);

        [Fact]
        public async Task Rows_become_name_number_class_date_and_status_code_with_a_tidy_name()
        {
            var r = await Make(new List<DashboardAdmissionRow> { Row(1), Row(2, "Ravi", "Kumar", "Singh", "ADMITTED"), Row(3, "Meera", null, null, "REJECTED"), Row(4, "  Tara ", " ", "Das") }).Svc.GetRecentAdmissionsAsync("S", 5, default);
            Assert.True(r.Status);
            Assert.Equal(new[] { "Asha Rao", "Ravi Kumar Singh", "Meera", "Tara Das" }, r.Data!.Select(d => d.ApplicantName));
            Assert.Equal(new[] { "APPLICATION_SUBMITTED", "ADMITTED", "REJECTED", "APPLICATION_SUBMITTED" }, r.Data!.Select(d => d.Status));
            Assert.Equal(("APP-1", "Class 5", new DateOnly(2026, 12, 20)), (r.Data![0].ApplicationNumber, r.Data[0].AppliedClass, r.Data[0].ApplicationDate));
        }

        [Fact]
        public async Task No_applications_is_an_empty_list_not_an_error()
        {
            var r = await Make(new List<DashboardAdmissionRow>()).Svc.GetRecentAdmissionsAsync("S", 5, default);
            Assert.True(r.Status);
            Assert.Empty(r.Data!);
        }

        [Theory]
        [InlineData(5, 5)] [InlineData(1, 1)] [InlineData(20, 20)] [InlineData(21, 20)] [InlineData(5000, 20)]
        public async Task The_limit_is_passed_on_and_cut_to_20(int asked, int used)
        {
            var seen = -1;
            var repo = Fake.Of<ISchoolAdminDashboardRepository>(new() { ["RecentAdmissionsAsync"] = (Func<object?[], object?>)(a => { seen = (int)a[1]!; return new List<DashboardAdmissionRow>(); }) });
            await new SchoolAdminListsService(repo, NullLogger<SchoolAdminListsService>.Instance).GetRecentAdmissionsAsync("S", asked, default);
            Assert.Equal(used, seen);
        }

        [Theory]
        [InlineData(0)] [InlineData(-3)]
        public async Task A_take_below_1_is_400_and_reads_nothing(int take)
        {
            var (svc, repo) = Make(new List<DashboardAdmissionRow>());
            Assert.Equal(400, (await svc.GetRecentAdmissionsAsync("S", take, default)).StatusCode);
            Assert.Empty(repo.Calls);
        }

        [Fact]
        public async Task A_missing_school_is_400_and_a_failure_is_a_safe_500()
        {
            Assert.Equal(400, (await Make(null).Svc.GetRecentAdmissionsAsync(null, 5, default)).StatusCode);
            var failed = await Make(new InvalidOperationException("boom password=secret")).Svc.GetRecentAdmissionsAsync("S", 5, default);
            Assert.Equal(500, failed.StatusCode);
            Assert.DoesNotContain("boom", failed.Message);
            Assert.Null(failed.Data);
        }

        [Fact]
        public async Task The_school_asked_about_is_the_school_given()
        {
            string? seen = null;
            var repo = Fake.Of<ISchoolAdminDashboardRepository>(new() { ["RecentAdmissionsAsync"] = (Func<object?[], object?>)(a => { seen = (string?)a[0]; return new List<DashboardAdmissionRow>(); }) });
            await new SchoolAdminListsService(repo, NullLogger<SchoolAdminListsService>.Instance).GetRecentAdmissionsAsync("SCH-A", 5, default);
            Assert.Equal("SCH-A", seen);
        }
    }

    /// <summary>The list queries on a real PostgreSQL schema (SMSS_ALERT_MODEL_CONN, a SCRATCH database).</summary>
    public class SchoolAdminListsDbTests
    {
        private static string Conn => Environment.GetEnvironmentVariable(AlertModelFactAttribute.Variable)! + ";Options=-c session_replication_role=replica";
        private static dbContext Ctx() => new(new DbContextOptionsBuilder<dbContext>().UseNpgsql(Conn).Options);

        private sealed class Seed : IAsyncDisposable
        {
            public readonly string School = "SC" + Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();
            public long Year, ClassId;
            public int Active;
            private readonly NpgsqlConnection _c = new(Conn);
            private int _n;
            public async Task StartAsync()
            {
                await _c.OpenAsync();
                Active = (int)await Lookup("select sid from lut_status where sname='Active' and stype='general status' limit 1", "insert into lut_status(sname,stype,isactive) values ('Active','general status',true) returning sid");
                await Exec($"insert into tb_schools(school_id,school_code,school_name,show_on_website,created_at,updated_at,school_status_id) values ('{School}','{School}','Test school',false,now(),now(),{Active})");
                Year = await Insert($"insert into tb_academic_years(school_id,year_name,start_date,end_date,is_current,status_id,created_at,updated_at) values ('{School}','2026-27','2026-04-01','2027-03-31',true,{Active},now(),now()) returning academic_year_id");
                ClassId = await Insert($"insert into tb_classes(school_id,class_name,sequence_order,status_id,created_at,updated_at) values ('{School}','Class 5',5,{Active},now(),now()) returning class_id");
            }
            private async Task<long> Lookup(string find, string create) => await Scalar(find) is long v ? v : await Insert(create);
            public Task<int> Exec(string sql) { using var cmd = new NpgsqlCommand(sql, _c); return cmd.ExecuteNonQueryAsync(); }
            public async Task<object?> Scalar(string sql) { using var cmd = new NpgsqlCommand(sql, _c); var v = await cmd.ExecuteScalarAsync(); return v is DBNull ? null : v is int i ? (long)i : v; }
            public async Task<long> Insert(string sql) => Convert.ToInt64(await Scalar(sql));
            public async Task<int> Status(string code) => (int)await Lookup($"select sid from lut_status where sname='{code}' and stype='ADMISSION_STATUS' limit 1", $"insert into lut_status(sname,stype,isactive) values ('{code}','ADMISSION_STATUS',true) returning sid");

            /// <summary>An application with plenty of personal data on it, none of which may come back.</summary>
            public async Task<long> Application(string first, string date, string status = "APPLICATION_SUBMITTED", long? classId = null)
            {
                var st = await Status(status);
                var n = ++_n;
                return await Insert($@"insert into tb_admissions(school_id,application_number,academic_year_id,applied_class_id,admission_type_id,applicant_first_name,applicant_last_name,date_of_birth,aadhar_number,email,mobile_number,
                                         guardian_name,guardian_relationship,guardian_mobile_number,application_date,status_id,created_at,updated_at)
                                       values ('{School}','{School[2..8]}-{n:D3}',{Year},{classId ?? ClassId},1,'{first}','Rao','2015-01-01','123456789012','a@b.c','9999999999','Parent','FATHER','8888888888','{date}',{st},now(),now()) returning admission_id");
            }
            public async ValueTask DisposeAsync() => await _c.DisposeAsync();
        }

        [AlertModelFact]
        public async Task Recent_admissions_are_newest_first_limited_scoped_to_the_school_and_carry_the_real_status()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();   // another school: never listed
            for (var i = 1; i <= 7; i++) await s.Application("Kid" + i, $"2026-12-{10 + i:D2}", i == 7 ? "ADMITTED" : i == 6 ? "REJECTED" : "APPLICATION_SUBMITTED");
            await other.Application("Intruder", "2026-12-25");

            await using var db = Ctx();
            var repo = new SchoolAdminDashboardRepository(db);
            var rows = await repo.RecentAdmissionsAsync(s.School, 5, default);
            Assert.Equal(new[] { "Kid7", "Kid6", "Kid5", "Kid4", "Kid3" }, rows.Select(r => r.FirstName));
            Assert.Equal(new[] { "ADMITTED", "REJECTED", "APPLICATION_SUBMITTED" }, rows.Take(3).Select(r => r.StatusCode));
            Assert.All(rows, r => Assert.Equal("Class 5", r.ClassName));
            Assert.DoesNotContain(rows, r => r.FirstName == "Intruder");
            Assert.Equal(2, (await repo.RecentAdmissionsAsync(s.School, 2, default)).Count);
            Assert.Single(await repo.RecentAdmissionsAsync(other.School, 5, default));

            // the service output carries only the six allowed fields: no phone, Aadhaar, e-mail or guardian anywhere in the serialized answer
            var svc = new SchoolAdminListsService(repo, NullLogger<SchoolAdminListsService>.Instance);
            var json = System.Text.Json.JsonSerializer.Serialize((await svc.GetRecentAdmissionsAsync(s.School, 5, default)).Data);
            foreach (var secret in new[] { "9999999999", "8888888888", "123456789012", "a@b.c", "Parent", "FATHER", "2015" }) Assert.DoesNotContain(secret, json);
        }

        [AlertModelFact]
        public async Task A_school_with_no_applications_gets_an_empty_list()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var db = Ctx();
            Assert.Empty(await new SchoolAdminDashboardRepository(db).RecentAdmissionsAsync(s.School, 5, default));
        }

        [AlertModelFact]
        public async Task The_first_period_is_the_earliest_Active_period_of_the_default_schedule_breaks_and_other_schedules_ignored()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();
            await using var db = Ctx();
            var repo = new SchoolAdminDashboardRepository(db);
            Assert.Null(await repo.FirstPeriodStartAsync(s.School, s.Active, default));   // no timetable at all: the 10:00 fallback applies

            var def = await s.Insert($"insert into tb_period_schedules(school_id,schedule_name,is_default,status_id,created_at,updated_at) values ('{s.School}','Regular',true,{s.Active},now(),now()) returning schedule_id");
            var winter = await s.Insert($"insert into tb_period_schedules(school_id,schedule_name,is_default,status_id,created_at,updated_at) values ('{s.School}','Winter',false,{s.Active},now(),now()) returning schedule_id");
            var oth = await other.Insert($"insert into tb_period_schedules(school_id,schedule_name,is_default,status_id,created_at,updated_at) values ('{other.School}','Regular',true,{other.Active},now(),now()) returning schedule_id");
            string P(string school, long sched, string type, int? no, int order, string from, string to, int status) =>
                $"insert into tb_periods(school_id,schedule_id,slot_type,period_number,slot_label,slot_order,start_time,end_time,status_id,created_at,updated_at) values ('{school}',{sched},'{type}',{(no?.ToString() ?? "null")},{(type == "BREAK" ? "'Break'" : "null")},{order},'{from}','{to}',{status},now(),now())";
            await s.Exec(P(s.School, def, "PERIOD", 1, 1, "08:15", "09:00", s.Active));
            await s.Exec(P(s.School, def, "PERIOD", 2, 2, "09:00", "09:45", s.Active));
            await s.Exec(P(s.School, def, "BREAK", null, 3, "07:30", "07:45", s.Active));      // a break is not a period
            await s.Exec(P(s.School, winter, "PERIOD", 1, 1, "06:00", "06:45", s.Active));      // not the default schedule
            await other.Exec(P(other.School, oth, "PERIOD", 1, 1, "05:00", "05:45", other.Active));   // another school
            Assert.Equal(new TimeOnly(8, 15), await repo.FirstPeriodStartAsync(s.School, s.Active, default));
            Assert.Equal(new TimeOnly(5, 0), await repo.FirstPeriodStartAsync(other.School, other.Active, default));
        }

        [AlertModelFact]
        public async Task Notices_take_returns_the_newest_N_of_this_school_active_only()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();
            for (var i = 1; i <= 8; i++) await s.Exec($"insert into tb_notices(school_id,title,body,audience,created_by,published_at,status_id,created_at,updated_at) values ('{s.School}','N{i}','b','ALL',1,'2026-12-{10 + i:D2} 05:00+00',{s.Active},now(),now())");
            await s.Exec($"insert into tb_notices(school_id,title,body,audience,created_by,published_at,status_id,created_at,updated_at) values ('{s.School}','Deleted','b','ALL',1,'2026-12-30 05:00+00',0,now(),now())");
            await other.Exec($"insert into tb_notices(school_id,title,body,audience,created_by,published_at,status_id,created_at,updated_at) values ('{other.School}','Other school','b','ALL',1,'2026-12-31 05:00+00',{other.Active},now(),now())");
            await using var db = Ctx();
            var repo = new NoticeRepository(db);
            var five = await repo.ListAsync(s.School, 1, new NoticeFilter(Take: 5), s.Active, default);
            Assert.Equal(new[] { "N8", "N7", "N6", "N5", "N4" }, five.Select(r => r.Title));
            Assert.Equal(8, (await repo.ListAsync(s.School, 1, new NoticeFilter(), s.Active, default)).Count);   // no take: everything, as before
        }
    }
}
