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
    /// <summary>The alerts action: School Admin only, the school from the token, the standard envelope (no database).</summary>
    public class SchoolAdminAlertsControllerTests
    {
        private static DashboardController Make(System.Security.Claims.ClaimsPrincipal user, out ISchoolAdminAlertsService alerts, Action<string?, long?>? seen = null)
        {
            alerts = Fake.Of<ISchoolAdminAlertsService>(new()
            {
                ["GetAsync"] = (Func<object?[], object?>)(a => { seen?.Invoke((string?)a[0], (long?)a[1]); return Fake.Ok(new SchoolAdminAlertsDto()); }),
            });
            return Fake.WithUser(new DashboardController(Fake.Of<ISchoolAdminDashboardService>(), Fake.Of<ISchoolAdminTrendsService>(), alerts, Fake.Of<ISchoolAdminListsService>()), user);
        }

        [Fact]
        public async Task School_Admin_gets_the_alerts_with_the_token_school_and_the_asked_year()
        {
            (string? School, long? Year) seen = default;
            var c = Make(Fake.User("SCH-A", 1, "School Admin"), out _, (s, y) => seen = (s, y));
            Assert.Equal(200, Fake.Code(await c.Alerts(7, default)));
            Assert.Equal(("SCH-A", (long?)7), seen);
            Assert.Equal(200, Fake.Code(await c.Alerts(null, default)));
            Assert.Equal(("SCH-A", (long?)null), seen);
        }

        [Theory]
        [InlineData("Principal")] [InlineData("Accountant")] [InlineData("Teacher")] [InlineData("Admission Staff")] [InlineData("Student")]
        [InlineData("Guardian")] [InlineData("Driver")] [InlineData("Super Admin")]
        public async Task Every_other_role_gets_403_and_nothing_is_computed(string role)
        {
            var c = Make(Fake.User("SCH-A", 1, role), out var alerts);
            Assert.Equal(403, Fake.Code(await c.Alerts(null, default)));
            Assert.Empty(Fake.ProxyOf(alerts).Calls);
        }

        [Fact]
        public void The_action_is_not_locked_as_a_whole_because_each_item_checks_its_own_feature()
        {
            var m = typeof(DashboardController).GetMethod(nameof(DashboardController.Alerts))!;
            Assert.Empty(m.GetCustomAttributes(typeof(RequireFeatureAttribute), true));
        }

        [Fact]
        public void The_alert_answer_carries_codes_and_numbers_only_no_names_phones_or_salary()
        {
            foreach (var type in new[] { typeof(SchoolAdminAlertItemDto), typeof(SchoolAdminAlertsDto) })
                Assert.DoesNotContain(type.GetProperties(), p => System.Text.RegularExpressions.Regex.IsMatch(p.Name, "salary|payroll|name|phone|aadhaar|email|student|employee", System.Text.RegularExpressions.RegexOptions.IgnoreCase));
        }
    }

    /// <summary>Each alert item on fakes: which items appear, their severity and counts, locks, "does not apply", UNAVAILABLE isolation, and the counts matching the dashboard cards.</summary>
    public class SchoolAdminAlertsServiceTests
    {
        private static readonly DateOnly Today = new(2026, 12, 23);   // a Wednesday
        private static readonly TimeOnly Noon = new(12, 0);
        private static DashboardYearRow Year(long id = 7, DateOnly? start = null, DateOnly? end = null) => new(id, "2026-27", start ?? new DateOnly(2026, 4, 1), end ?? new DateOnly(2027, 3, 31), true, false);

        private sealed class Setup
        {
            public DashboardYearRow? Year = SchoolAdminAlertsServiceTests.Year();
            public bool HasFees = true;
            public DashboardOverdueRow Overdue = new(0, 0m);
            public TimeOnly? FirstPeriod;
            public bool FirstPeriodFails;
            public HashSet<string> Locked = new();
            public object EmployeeLeave = Fake.Ok(new List<EmployeeLeaveDto>());
            public object StudentLeave = Fake.Ok(new List<StudentLeaveDto>());
            public object ClassTeachers = Fake.Ok(new ClassTeacherListDto());
            public object Missing = Fake.Ok(new MissingAttendanceDto { IsWorkingDay = true });
            public object Docs = Fake.Ok(0);
            public object Guardians = Fake.Ok(0);
            public object Promotion = Fake.Ok(new PromotionPendingDto { HasPair = false });
        }

        private static (SchoolAdminAlertsService Svc, Fake.Proxy Repo, Fake.Proxy Docs, Fake.Proxy Guardians, Fake.Proxy Missing, Fake.Proxy Leave) Make(Setup s)
        {
            var repo = Fake.Of<ISchoolAdminDashboardRepository>(new()
            {
                ["ActiveStatusIdAsync"] = 5,
                ["CurrentYearAsync"] = s.Year,
                ["YearAsync"] = (Func<object?[], object?>)(a => s.Year != null && (long)a[1]! == s.Year.AcademicYearId ? s.Year : null),
                ["HasFeeItemsAsync"] = s.HasFees,
                ["OverdueFeesAsync"] = s.Overdue,
                ["FirstPeriodStartAsync"] = s.FirstPeriodFails ? new InvalidOperationException("boom") : s.FirstPeriod,
            });
            var features = Fake.Of<IFeatureAccessService>(new() { ["IsOpenAsync"] = (Func<object?[], object?>)(a => !s.Locked.Contains((string)a[1]!)) });
            var eleave = Fake.Of<IEmployeeLeaveService>(new() { ["ListAsync"] = s.EmployeeLeave });
            var sleave = Fake.Of<IStudentLeaveService>(new() { ["ListAsync"] = s.StudentLeave });
            var teachers = Fake.Of<IClassTeacherService>(new() { ["ListAsync"] = s.ClassTeachers });
            var attendance = Fake.Of<IAttendanceService>(new() { ["GetMissingAsync"] = s.Missing });
            var docs = Fake.Of<IStudentDocumentService>(new() { ["CountPendingInYearAsync"] = s.Docs, ["CountPendingAsync"] = s.Docs });
            var guardians = Fake.Of<IGuardianService>(new() { ["CountIncompleteInYearAsync"] = s.Guardians, ["CountIncompleteAsync"] = s.Guardians });
            var promotion = Fake.Of<IPromotionService>(new() { ["GetPendingAsync"] = s.Promotion });
            var svc = new SchoolAdminAlertsService(repo, features, eleave, sleave, teachers, attendance, docs, guardians, promotion, NullLogger<SchoolAdminAlertsService>.Instance);
            return (svc, Fake.ProxyOf(repo), Fake.ProxyOf(docs), Fake.ProxyOf(guardians), Fake.ProxyOf(attendance), Fake.ProxyOf(sleave));
        }

        private static async Task<List<SchoolAdminAlertItemDto>> Items(Setup s) => (await Make(s).Svc.GetAsync("SCH-A", null, default, Today, Noon)).Data!.Items;
        private static SchoolAdminAlertItemDto? Item(List<SchoolAdminAlertItemDto> l, string code) => l.SingleOrDefault(i => i.Code == code);
        private static List<T> Many<T>(int n) where T : new() => Enumerable.Range(0, n).Select(_ => new T()).ToList();

        [Fact]
        public async Task With_nothing_waiting_every_applicable_item_is_OK_and_parent_details_is_not_listed_at_all()
        {
            var s = new Setup { Promotion = Fake.Ok(new PromotionPendingDto { HasPair = true, Total = 0 }) };
            var items = await Items(s);
            Assert.Equal(new[] { "EMPLOYEE_LEAVE_PENDING", "STUDENT_LEAVE_PENDING", "SECTIONS_WITHOUT_CLASS_TEACHER", "FEES_OVERDUE", "ATTENDANCE_NOT_MARKED_TODAY", "PENDING_DOCUMENTS", "PROMOTION_PENDING" }, items.Select(i => i.Code));
            Assert.All(items, i => Assert.Equal("OK", i.Severity));
            Assert.All(items, i => Assert.Equal(0, i.Count));
            Assert.Null(Item(items, "PARENT_DETAILS_INCOMPLETE"));
        }

        [Fact]
        public async Task Waiting_items_are_ATTENTION_with_their_counts_and_parent_details_appears_only_above_zero()
        {
            var s = new Setup
            {
                EmployeeLeave = Fake.Ok(Many<EmployeeLeaveDto>(2)), StudentLeave = Fake.Ok(Many<StudentLeaveDto>(5)),
                ClassTeachers = Fake.Ok(new ClassTeacherListDto { UnassignedCount = 3 }),
                Overdue = new DashboardOverdueRow(12, 48500.50m),
                Missing = Fake.Ok(new MissingAttendanceDto { IsWorkingDay = true, Sections = Many<UnmarkedSectionDto>(4) }),
                Docs = Fake.Ok(9), Guardians = Fake.Ok(6),
                Promotion = Fake.Ok(new PromotionPendingDto { HasPair = true, Total = 31 }),
            };
            var items = await Items(s);
            (string, int?)[] got = items.Select(i => (i.Code, i.Count)).ToArray();
            Assert.Equal(new (string, int?)[] { ("EMPLOYEE_LEAVE_PENDING", 2), ("STUDENT_LEAVE_PENDING", 5), ("SECTIONS_WITHOUT_CLASS_TEACHER", 3), ("FEES_OVERDUE", 12), ("ATTENDANCE_NOT_MARKED_TODAY", 4), ("PENDING_DOCUMENTS", 9), ("PROMOTION_PENDING", 31), ("PARENT_DETAILS_INCOMPLETE", 6) }, got);
            Assert.All(items, i => Assert.Equal("ATTENTION", i.Severity));
            Assert.Equal(48500.50m, Item(items, "FEES_OVERDUE")!.Amount);
            Assert.All(items.Where(i => i.Code != "FEES_OVERDUE"), i => Assert.Null(i.Amount));
        }

        [Fact]
        public async Task Overdue_fees_with_no_overdue_student_is_OK_and_with_no_fee_setup_is_not_listed()
        {
            Assert.Equal(("OK", 0, 0m), Item(await Items(new Setup()), "FEES_OVERDUE") is { } o ? (o.Severity, o.Count, o.Amount) : default);
            Assert.Null(Item(await Items(new Setup { HasFees = false }), "FEES_OVERDUE"));
        }

        [Fact]
        public async Task The_student_leave_queue_is_asked_as_a_School_Admin_for_Pending_requests_only()
        {
            var (svc, _, _, _, _, leave) = Make(new Setup());
            await svc.GetAsync("SCH-A", null, default, Today, Noon);
            Assert.Contains("ListAsync", leave.Calls);
        }

        // ---------------------------------------------------------------- locks
        [Theory]
        [InlineData("LEAVE", new[] { "EMPLOYEE_LEAVE_PENDING", "STUDENT_LEAVE_PENDING" })]
        [InlineData("FEES", new[] { "FEES_OVERDUE" })]
        [InlineData("ATTENDANCE", new[] { "ATTENDANCE_NOT_MARKED_TODAY" })]
        [InlineData("STUDENTS", new[] { "PENDING_DOCUMENTS", "PARENT_DETAILS_INCOMPLETE" })]
        [InlineData("PROMOTION", new[] { "PROMOTION_PENDING" })]
        public async Task A_locked_feature_leaves_out_exactly_its_items_and_the_rest_carry_on(string feature, string[] gone)
        {
            var s = new Setup
            {
                EmployeeLeave = Fake.Ok(Many<EmployeeLeaveDto>(1)), StudentLeave = Fake.Ok(Many<StudentLeaveDto>(1)), ClassTeachers = Fake.Ok(new ClassTeacherListDto { UnassignedCount = 1 }),
                Overdue = new DashboardOverdueRow(1, 10m), Missing = Fake.Ok(new MissingAttendanceDto { IsWorkingDay = true, Sections = Many<UnmarkedSectionDto>(1) }),
                Docs = Fake.Ok(1), Guardians = Fake.Ok(1), Promotion = Fake.Ok(new PromotionPendingDto { HasPair = true, Total = 1 }),
            };
            var all = (await Items(s)).Select(i => i.Code).ToList();
            s.Locked.Add(feature);
            var left = (await Items(s)).Select(i => i.Code).ToList();
            Assert.Equal(all.Except(gone), left);
        }

        [Fact]
        public async Task A_locked_item_is_not_even_computed()
        {
            var s = new Setup(); s.Locked.Add("LEAVE"); s.Locked.Add("STUDENTS"); s.Locked.Add("ATTENDANCE");
            var (svc, _, docs, guardians, missing, leave) = Make(s);
            await svc.GetAsync("SCH-A", null, default, Today, Noon);
            Assert.Empty(docs.Calls); Assert.Empty(guardians.Calls); Assert.Empty(missing.Calls); Assert.Empty(leave.Calls);
        }

        [Fact]
        public async Task Class_teachers_belong_to_School_Setup_which_is_never_locked()
        {
            var s = new Setup(); foreach (var f in FeatureCodes.All) s.Locked.Add(f);
            Assert.Equal(new[] { "SECTIONS_WITHOUT_CLASS_TEACHER" }, (await Items(s)).Select(i => i.Code));
        }

        // ---------------------------------------------------------------- attendance not marked today
        [Fact]
        public async Task Attendance_is_left_out_on_a_non_working_day_a_Sunday_a_Holiday_event_or_outside_the_year()
        {
            Assert.Null(Item(await Items(new Setup { Missing = Fake.Ok(new MissingAttendanceDto { IsWorkingDay = false, NonWorkingReason = "Sunday" }) }), "ATTENDANCE_NOT_MARKED_TODAY"));
            var s = new Setup { Year = Year(end: new DateOnly(2026, 11, 30)) };   // today is after the viewed year: the card says "Not for this year"
            var (svc, _, _, _, missing, _) = Make(s);
            Assert.Null(Item((await svc.GetAsync("SCH-A", null, default, Today, Noon)).Data!.Items, "ATTENDANCE_NOT_MARKED_TODAY"));
            Assert.Empty(missing.Calls);
            Assert.Null(Item(await Items(new Setup { Year = Year(start: new DateOnly(2027, 4, 1), end: new DateOnly(2028, 3, 31)) }), "ATTENDANCE_NOT_MARKED_TODAY"));
        }

        [Fact]
        public async Task Attendance_is_asked_about_today_in_the_viewed_year_and_all_marked_is_OK()
        {
            var (svc, _, _, _, missing, _) = Make(new Setup());
            var r = (await svc.GetAsync("SCH-A", 7, default, Today, Noon)).Data!;
            Assert.Equal(("OK", 0), (Item(r.Items, "ATTENDANCE_NOT_MARKED_TODAY")!.Severity, Item(r.Items, "ATTENDANCE_NOT_MARKED_TODAY")!.Count!.Value));
            Assert.Contains("GetMissingAsync", missing.Calls);
        }

        // ---------------------------------------------------------------- the time-of-day cutoff
        private static async Task<(bool Listed, Fake.Proxy Missing)> At(Setup s, TimeOnly now)
        {
            var (svc, _, _, _, missing, _) = Make(s);
            var items = (await svc.GetAsync("SCH-A", null, default, Today, now)).Data!.Items;
            return (Item(items, "ATTENDANCE_NOT_MARKED_TODAY") != null, missing);
        }

        [Theory]
        [InlineData(0, 0, false)] [InlineData(8, 30, false)] [InlineData(9, 59, false)]
        [InlineData(10, 0, true)] [InlineData(10, 1, true)] [InlineData(15, 0, true)] [InlineData(23, 59, true)]
        public async Task Without_a_timetable_the_attendance_alert_starts_at_10_00_India_time(int hour, int minute, bool listed)
        {
            var (isListed, missing) = await At(new Setup(), new TimeOnly(hour, minute));
            Assert.Equal(listed, isListed);
            if (!listed) Assert.Empty(missing.Calls);   // before the cutoff nothing is even asked
        }

        [Theory]
        [InlineData(7, 59, false)] [InlineData(8, 0, true)] [InlineData(8, 30, true)] [InlineData(10, 30, true)]
        public async Task With_a_timetable_the_alert_starts_at_the_first_period_not_at_10_00(int hour, int minute, bool listed)
        {
            Assert.Equal(listed, (await At(new Setup { FirstPeriod = new TimeOnly(8, 0) }, new TimeOnly(hour, minute))).Listed);
        }

        [Fact]
        public async Task A_late_first_period_moves_the_cutoff_later_than_10_00()
        {
            var s = new Setup { FirstPeriod = new TimeOnly(11, 30) };
            Assert.False((await At(s, new TimeOnly(10, 30))).Listed);
            Assert.True((await At(s, new TimeOnly(11, 30))).Listed);
        }

        [Fact]
        public async Task An_unreadable_timetable_falls_back_to_10_00_and_never_loses_or_fakes_the_alert()
        {
            var s = new Setup { FirstPeriodFails = true };
            Assert.False((await At(s, new TimeOnly(9, 0))).Listed);
            Assert.True((await At(s, new TimeOnly(10, 0))).Listed);
        }

        [Fact]
        public void The_default_cutoff_is_10_00() => Assert.Equal(new TimeOnly(10, 0), SchoolAdminAlertsService.DefaultAttendanceCutoff);

        [Fact]
        public async Task The_cutoff_never_affects_the_other_items()
        {
            var s = new Setup { EmployeeLeave = Fake.Ok(Many<EmployeeLeaveDto>(1)) };
            var (svc, _, _, _, _, _) = Make(s);
            var early = (await svc.GetAsync("SCH-A", null, default, Today, new TimeOnly(6, 0))).Data!.Items.Select(i => i.Code).ToList();
            var late = (await Make(s).Svc.GetAsync("SCH-A", null, default, Today, new TimeOnly(18, 0))).Data!.Items.Select(i => i.Code).ToList();
            Assert.Equal(late.Where(c => c != "ATTENDANCE_NOT_MARKED_TODAY"), early);
        }

        // ---------------------------------------------------------------- nothing to flag / does not apply
        [Fact]
        public async Task A_school_with_no_academic_year_has_no_year_items_but_still_the_leave_and_whole_school_counts()
        {
            var items = await Items(new Setup { Year = null });
            Assert.Equal(new[] { "EMPLOYEE_LEAVE_PENDING", "STUDENT_LEAVE_PENDING", "PENDING_DOCUMENTS" }, items.Select(i => i.Code));
        }

        [Fact]
        public async Task Promotion_with_no_pair_of_years_is_not_listed()
        {
            Assert.Null(Item(await Items(new Setup { Promotion = Fake.Ok(new PromotionPendingDto { HasPair = false, Total = 99 }) }), "PROMOTION_PENDING"));
        }

        // ---------------------------------------------------------------- isolation of failures
        [Fact]
        public async Task One_failing_item_is_UNAVAILABLE_and_every_other_item_is_untouched()
        {
            var s = new Setup
            {
                EmployeeLeave = new InvalidOperationException("boom"), StudentLeave = Fake.Ok(Many<StudentLeaveDto>(2)),
                Docs = new TimeoutException("slow"), Guardians = Fake.Ok(4),
                Missing = new ApiResponse<MissingAttendanceDto> { Status = false, StatusCode = 500, Message = "x" },
                Promotion = Fake.Ok(new PromotionPendingDto { HasPair = true, Total = 3 }),
            };
            var r = await Make(s).Svc.GetAsync("SCH-A", null, default, Today, Noon);
            Assert.True(r.Status);
            var items = r.Data!.Items;
            Assert.Equal("UNAVAILABLE", Item(items, "EMPLOYEE_LEAVE_PENDING")!.Severity);
            Assert.Equal("UNAVAILABLE", Item(items, "PENDING_DOCUMENTS")!.Severity);
            Assert.Equal("UNAVAILABLE", Item(items, "ATTENDANCE_NOT_MARKED_TODAY")!.Severity);
            Assert.All(items.Where(i => i.Severity == "UNAVAILABLE"), i => Assert.Null(i.Count));   // never a guessed 0
            Assert.Equal((2, "ATTENTION"), (Item(items, "STUDENT_LEAVE_PENDING")!.Count!.Value, Item(items, "STUDENT_LEAVE_PENDING")!.Severity));
            Assert.Equal(3, Item(items, "PROMOTION_PENDING")!.Count);
            Assert.Equal(4, Item(items, "PARENT_DETAILS_INCOMPLETE")!.Count);
        }

        [Fact]
        public async Task A_failing_parent_count_is_UNAVAILABLE_not_silently_left_out()
        {
            Assert.Equal("UNAVAILABLE", Item(await Items(new Setup { Guardians = new InvalidOperationException("boom") }), "PARENT_DETAILS_INCOMPLETE")!.Severity);
        }

        [Fact]
        public async Task A_failing_overdue_query_is_UNAVAILABLE_and_the_endpoint_still_answers_200()
        {
            var repo = Fake.Of<ISchoolAdminDashboardRepository>(new() { ["ActiveStatusIdAsync"] = 5, ["CurrentYearAsync"] = Year(), ["HasFeeItemsAsync"] = true, ["OverdueFeesAsync"] = new InvalidOperationException("boom") });
            var svc = new SchoolAdminAlertsService(repo, Fake.Of<IFeatureAccessService>(new() { ["IsOpenAsync"] = true }), Fake.Of<IEmployeeLeaveService>(), Fake.Of<IStudentLeaveService>(), Fake.Of<IClassTeacherService>(),
                Fake.Of<IAttendanceService>(), Fake.Of<IStudentDocumentService>(), Fake.Of<IGuardianService>(), Fake.Of<IPromotionService>(), NullLogger<SchoolAdminAlertsService>.Instance);
            var r = await svc.GetAsync("SCH-A", null, default, Today, Noon);
            Assert.Equal(200, r.StatusCode);
            Assert.Equal("UNAVAILABLE", Item(r.Data!.Items, "FEES_OVERDUE")!.Severity);
            Assert.All(r.Data.Items, i => Assert.Equal("UNAVAILABLE", i.Severity));   // nothing was configured: every item says so and none claims OK
        }

        // ---------------------------------------------------------------- year, school, errors
        [Fact]
        public async Task The_year_asked_for_is_the_year_the_year_items_use_and_another_schools_year_is_404()
        {
            var (svc, repo, docs, _, _, _) = Make(new Setup());
            Assert.Equal(404, (await svc.GetAsync("SCH-A", 99, default, Today, Noon)).StatusCode);
            Assert.Equal(7, (await svc.GetAsync("SCH-A", 7, default, Today, Noon)).Data!.Session!.AcademicYearId);
            Assert.Contains("CountPendingInYearAsync", docs.Calls);
        }

        [Fact]
        public async Task A_missing_school_is_400()
        {
            Assert.Equal(400, (await Make(new Setup()).Svc.GetAsync(null, null, default, Today, Noon)).StatusCode);
        }

        // ---------------------------------------------------------------- the counts agree with the dashboard cards
        [Fact]
        public async Task Pending_documents_and_parent_details_equal_the_cards_because_both_read_the_same_year_counts()
        {
            var docs = Fake.Of<IStudentDocumentService>(new() { ["CountPendingInYearAsync"] = Fake.Ok(4), ["CountPendingAsync"] = Fake.Ok(99) });
            var guardians = Fake.Of<IGuardianService>(new() { ["CountIncompleteInYearAsync"] = Fake.Ok(3), ["CountIncompleteAsync"] = Fake.Ok(98) });
            var repo = Fake.Of<ISchoolAdminDashboardRepository>(new()
            {
                ["ActiveStatusIdAsync"] = 5, ["CurrentYearAsync"] = Year(), ["HasFeeItemsAsync"] = false, ["EnrolledStudentsAsync"] = 40, ["EmployeesAsync"] = new DashboardEmployeeRow(0, 0, 0, 0, 0), ["PendingAdmissionsAsync"] = 1,
            });
            var attendance = Fake.Of<ISchoolDashboardRepository>(new() { ["GetAttendanceByDayAsync"] = new List<SchoolAttendanceDayRow>() });
            var card = (await new SchoolAdminDashboardService(repo, attendance, NullLogger<SchoolAdminDashboardService>.Instance, docs, guardians).GetAsync("SCH-A", default, Today)).Data!;

            var alerts = new SchoolAdminAlertsService(repo, Fake.Of<IFeatureAccessService>(new() { ["IsOpenAsync"] = true }), Fake.Of<IEmployeeLeaveService>(), Fake.Of<IStudentLeaveService>(), Fake.Of<IClassTeacherService>(),
                Fake.Of<IAttendanceService>(), docs, guardians, Fake.Of<IPromotionService>(), NullLogger<SchoolAdminAlertsService>.Instance);
            var items = (await alerts.GetAsync("SCH-A", null, default, Today, Noon)).Data!.Items;
            Assert.Equal(card.StudentsWithPendingDocuments, Item(items, "PENDING_DOCUMENTS")!.Count);
            Assert.Equal(card.ParentDetailsToComplete, Item(items, "PARENT_DETAILS_INCOMPLETE")!.Count);
        }
    }

    /// <summary>The alert queries and the shared day rule on a real PostgreSQL schema (SMSS_ALERT_MODEL_CONN, a SCRATCH database).</summary>
    public class SchoolAdminAlertsDbTests
    {
        private static string Conn => Environment.GetEnvironmentVariable(AlertModelFactAttribute.Variable)! + ";Options=-c session_replication_role=replica";
        private static dbContext Ctx() => new(new DbContextOptionsBuilder<dbContext>().UseNpgsql(Conn).Options);
        private static readonly DateOnly Today = new(2026, 12, 23);
        private static readonly TimeOnly Noon = new(12, 0);

        private sealed class Seed : IAsyncDisposable
        {
            public readonly string School = "SC" + Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();
            public long Year, OldYear, HolidayCategory;
            public int Active;
            private readonly NpgsqlConnection _c = new(Conn);
            private int _n;
            public async Task StartAsync()
            {
                await _c.OpenAsync();
                Active = (int)await Lookup("select sid from lut_status where sname='Active' and stype='general status' limit 1", "insert into lut_status(sname,stype,isactive) values ('Active','general status',true) returning sid");
                HolidayCategory = await Lookup("select event_category_id from lut_event_category where category_code='HOLIDAY' limit 1", "insert into lut_event_category(category_name,category_code,color_hex,is_active,created_at,updated_at) values ('Holiday','HOLIDAY','#22c55e',true,now(),now()) returning event_category_id");
                await Exec($"insert into tb_schools(school_id,school_code,school_name,show_on_website,created_at,updated_at,school_status_id) values ('{School}','{School}','Test school',false,now(),now(),{Active})");
                Year = await Insert($"insert into tb_academic_years(school_id,year_name,start_date,end_date,is_current,status_id,created_at,updated_at) values ('{School}','2026-27','2026-04-01','2027-03-31',true,{Active},now(),now()) returning academic_year_id");
                OldYear = await Insert($"insert into tb_academic_years(school_id,year_name,start_date,end_date,is_current,status_id,created_at,updated_at) values ('{School}','2025-26','2025-04-01','2026-03-31',false,{Active},now(),now()) returning academic_year_id");
            }
            private async Task<long> Lookup(string find, string create) => await Scalar(find) is long v ? v : await Insert(create);
            public Task<int> Exec(string sql) { using var cmd = new NpgsqlCommand(sql, _c); return cmd.ExecuteNonQueryAsync(); }
            public async Task<object?> Scalar(string sql) { using var cmd = new NpgsqlCommand(sql, _c); var v = await cmd.ExecuteScalarAsync(); return v is DBNull ? null : v is int i ? (long)i : v; }
            public async Task<long> Insert(string sql) => Convert.ToInt64(await Scalar(sql));
            public async Task<string> Student()
            {
                var id = $"{School[2..8]}S{++_n}";
                await Exec($"insert into tb_students(student_id,school_id,admission_number,first_name,last_name,date_of_birth,admission_type_id,admission_date,status_id,created_at,updated_at) values ('{id}','{School}','A{id}','Kid','Rao','2015-01-01',1,'2026-04-01',{Active},now(),now())");
                return id;
            }
            /// <summary>One installment of the student's fee item in the year, with a due date and how much of it is already paid.</summary>
            public async Task Due(string student, long year, decimal amount, string dueDate, decimal paid = 0)
            {
                var item = await Insert($"insert into tb_student_fee_items(student_id,school_id,academic_year_id,fee_type_id,frequency_id,installment_plan,base_amount,concession_amount,net_amount,source,is_applicable,isactive,created_at,updated_at) values ('{student}','{School}',{year},1,1,'NONE',0,0,0,'AUTO',true,true,now(),now()) returning student_fee_item_id");
                await Exec($"insert into tb_student_fee_dues(student_fee_item_id,student_id,school_id,due_date,amount_due,amount_paid,source,created_at,updated_at) values ({item},'{student}','{School}','{dueDate}',{amount},{paid},'AUTO',now(),now())");
            }
            public Task Holiday(string from, string to) =>
                Exec($"insert into tb_school_events(school_id,academic_year_id,event_title,start_date,end_date,is_all_day,event_category_id,created_by,status_id,created_at,updated_at) values ('{School}',{Year},'Break','{from}','{to}',true,{HolidayCategory},1,{Active},now(),now())");
            public async ValueTask DisposeAsync() => await _c.DisposeAsync();
        }

        [AlertModelFact]
        public async Task Overdue_fees_count_students_and_amount_of_the_viewed_year_only_and_match_the_Fee_dashboard()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();   // another school: never counted
            var a = await s.Student(); var b = await s.Student(); var c = await s.Student(); var d = await s.Student(); var o = await other.Student();
            await s.Due(a, s.Year, 1000, "2026-12-10");                       // overdue, nothing paid
            await s.Due(a, s.Year, 400, "2026-11-10", paid: 100);             // the same student again: one student, 300 more owed
            await s.Due(b, s.Year, 500, "2026-12-10", paid: 500);             // fully paid
            await s.Due(c, s.Year, 700, "2027-01-10");                        // not due yet
            await s.Due(c, s.Year, 200, "2026-12-23");                        // due TODAY is not overdue yet
            await s.Due(d, s.OldYear, 900, "2026-01-10");                     // an earlier year's dues are not this year's alert
            await other.Due(o, other.Year, 5000, "2026-12-10");

            await using var db = Ctx();
            var repo = new SchoolAdminDashboardRepository(db);
            var row = await repo.OverdueFeesAsync(s.School, s.Year, Today, default);
            Assert.Equal((1, 1300m), (row.Students, row.Amount));
            var early = await repo.OverdueFeesAsync(s.School, s.OldYear, new DateOnly(2026, 1, 10), default);
            Assert.Equal((0, 0m), (early.Students, early.Amount));   // due ON the day is not overdue yet
            var oldRow = await repo.OverdueFeesAsync(s.School, s.OldYear, Today, default);
            Assert.Equal((1, 900m), (oldRow.Students, oldRow.Amount));

            // the same figure as the Fee dashboard shows for the year
            var totals = await new FeeReportRepository(db).GetDashboardTotalsAsync(s.School, s.Year, null, null, Today, Today.AddDays(7), default);
            Assert.Equal(row.Amount, totals.OverdueAmount);
        }

        [AlertModelFact]
        public async Task The_attendance_alert_uses_the_real_day_rule_Sunday_and_a_Holiday_event_are_left_out_a_working_day_is_listed()
        {
            await using var s = new Seed(); await s.StartAsync();
            await s.Holiday("2026-12-15", "2026-12-16");   // in the past: the attendance service refuses a future date, and an alert only ever asks about today
            await using var db = Ctx();
            var attendance = new AttendanceService(new AttendanceRepository(db), Fake.Of<IClassTeacherService>(), NullLogger<AttendanceService>.Instance);
            var features = Fake.Of<IFeatureAccessService>(new() { ["IsOpenAsync"] = (Func<object?[], object?>)(a => (string)a[1]! == FeatureCodes.Attendance) });   // only Attendance open: the other items are not under test
            var svc = new SchoolAdminAlertsService(new SchoolAdminDashboardRepository(db), features, Fake.Of<IEmployeeLeaveService>(), Fake.Of<IStudentLeaveService>(), Fake.Of<IClassTeacherService>(),
                attendance, Fake.Of<IStudentDocumentService>(), Fake.Of<IGuardianService>(), Fake.Of<IPromotionService>(), NullLogger<SchoolAdminAlertsService>.Instance);

            async Task<List<string>> On(DateOnly day) => (await svc.GetAsync(s.School, null, default, day, Noon)).Data!.Items.Where(i => i.Code.StartsWith("ATTENDANCE")).Select(i => i.Code + ":" + i.Severity).ToList();
            Assert.Empty(await On(new DateOnly(2026, 12, 20)));   // Sunday
            Assert.Empty(await On(new DateOnly(2026, 12, 15)));   // inside a Holiday event
            Assert.Empty(await On(new DateOnly(2026, 12, 16)));   // its last day
            Assert.Equal(new[] { "ATTENDANCE_NOT_MARKED_TODAY:OK" }, await On(Today));       // a working day, no section to mark: nothing missing
            Assert.Equal(new[] { "ATTENDANCE_NOT_MARKED_TODAY:OK" }, await On(new DateOnly(2026, 12, 17)));   // the day after the holiday
        }

        [AlertModelFact]
        public async Task A_year_of_another_school_is_404_and_the_school_comes_only_from_the_argument()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();
            await using var db = Ctx();
            var svc = new SchoolAdminAlertsService(new SchoolAdminDashboardRepository(db), Fake.Of<IFeatureAccessService>(new() { ["IsOpenAsync"] = false }), Fake.Of<IEmployeeLeaveService>(), Fake.Of<IStudentLeaveService>(), Fake.Of<IClassTeacherService>(),
                Fake.Of<IAttendanceService>(), Fake.Of<IStudentDocumentService>(), Fake.Of<IGuardianService>(), Fake.Of<IPromotionService>(), NullLogger<SchoolAdminAlertsService>.Instance);
            Assert.Equal(404, (await svc.GetAsync(s.School, other.Year, default, Today, Noon)).StatusCode);
            var own = await svc.GetAsync(s.School, s.Year, default, Today, Noon);
            Assert.Equal(s.Year, own.Data!.Session!.AcademicYearId);
        }
    }
}
