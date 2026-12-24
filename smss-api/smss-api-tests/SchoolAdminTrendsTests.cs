using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using smss_api.Controllers;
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
    /// <summary>The pure pieces of the two trend charts (no database).</summary>
    public class SchoolAdminTrendsHelperTests
    {
        // Wednesday 23 December 2026. 20 Dec and 13 Dec are Sundays.
        private static readonly DateOnly Today = new(2026, 12, 23);
        private static bool NotSunday(DateOnly d) => d.DayOfWeek != DayOfWeek.Sunday;

        [Fact]
        public void The_last_14_school_days_skip_Sundays_and_run_back_far_enough_to_find_14()
        {
            var days = SchoolAdminTrends.LastSchoolDays(Today, 14, 60, NotSunday);
            Assert.Equal(14, days.Count);
            Assert.Equal(new DateOnly(2026, 12, 8), days[0]);
            Assert.Equal(Today, days[^1]);
            Assert.DoesNotContain(days, d => d.DayOfWeek == DayOfWeek.Sunday);
            Assert.Equal(days.OrderBy(d => d), days);   // oldest first
        }

        [Fact]
        public void A_holiday_run_is_stepped_over_and_the_lookback_caps_a_very_long_one()
        {
            var holiday = new HashSet<DateOnly>(Enumerable.Range(0, 60).Select(i => Today.AddDays(-i)));
            Assert.Empty(SchoolAdminTrends.LastSchoolDays(Today, 14, 60, d => NotSunday(d) && !holiday.Contains(d)));   // nothing to draw, and it stops
            var someHoliday = SchoolAdminTrends.LastSchoolDays(Today, 14, 60, d => NotSunday(d) && d != new DateOnly(2026, 12, 15) && d != new DateOnly(2026, 12, 16));
            Assert.Equal(14, someHoliday.Count);
            Assert.Equal(new DateOnly(2026, 12, 5), someHoliday[0]);
        }

        [Fact]
        public void A_school_day_nobody_marked_is_a_gap_not_0_percent_and_a_Sunday_mark_is_ignored()
        {
            var days = new[] { new DateOnly(2026, 12, 21), new DateOnly(2026, 12, 22), Today };
            var points = SchoolAdminTrends.Points(days, new[] { new SchoolAttendanceDayRow(new DateOnly(2026, 12, 22), 3, 2), new SchoolAttendanceDayRow(new DateOnly(2026, 12, 20), 5, 5) });
            Assert.Equal(new decimal?[] { null, 66.7m, null }, points.Select(p => p.PresentPercent));
            Assert.Equal(new[] { 0, 3, 0 }, points.Select(p => p.Marked));
        }

        [Fact]
        public void The_average_is_present_over_marked_across_all_the_marks_and_null_when_nothing_is_marked()
        {
            var two = SchoolAdminTrends.Points(new[] { new DateOnly(2026, 12, 21), new DateOnly(2026, 12, 22) }, new[] { new SchoolAttendanceDayRow(new DateOnly(2026, 12, 21), 2, 2), new SchoolAttendanceDayRow(new DateOnly(2026, 12, 22), 3, 2) });
            Assert.Equal(80.0m, SchoolAdminTrends.Average(two));   // (2 + 2) / (2 + 3), not the mean of 100 and 66.7
            Assert.Null(SchoolAdminTrends.Average(SchoolAdminTrends.Points(new[] { Today }, Array.Empty<SchoolAttendanceDayRow>())));
            Assert.Null(SchoolAdminTrends.Average(new List<AttendanceTrendPointDto>()));
        }

        [Fact]
        public void Fee_months_end_with_the_viewed_month_and_leave_out_months_that_ended_before_the_year_began()
        {
            var dec = new DateOnly(2026, 12, 1);
            Assert.Equal(new[] { 7, 8, 9, 10, 11, 12 }, SchoolAdminTrends.FeeMonths(dec, new DateOnly(2026, 4, 1), 6).Select(m => m.Month));
            Assert.Equal(new[] { 10, 11, 12 }, SchoolAdminTrends.FeeMonths(dec, new DateOnly(2026, 10, 15), 6).Select(m => m.Month));   // October is half in the year: it stays
            Assert.Equal(new[] { 12 }, SchoolAdminTrends.FeeMonths(dec, new DateOnly(2026, 12, 1), 6).Select(m => m.Month));
            Assert.Equal(new[] { 2026, 2026, 2027 }, SchoolAdminTrends.FeeMonths(new DateOnly(2027, 1, 1), new DateOnly(2026, 11, 1), 6).Select(m => m.Year));   // across the new year
        }
    }

    /// <summary>The two trend actions: School Admin only, the school from the token, the standard envelope (no database).</summary>
    public class SchoolAdminTrendsControllerTests
    {
        private static DashboardController Make(System.Security.Claims.ClaimsPrincipal user, out ISchoolAdminTrendsService trends, Action<string?, long?>? seen = null)
        {
            trends = Fake.Of<ISchoolAdminTrendsService>(new()
            {
                ["GetAttendanceTrendAsync"] = (Func<object?[], object?>)(a => { seen?.Invoke((string?)a[0], (long?)a[1]); return Fake.Ok(new SchoolAdminAttendanceTrendDto()); }),
                ["GetFeeTrendAsync"] = (Func<object?[], object?>)(a => { seen?.Invoke((string?)a[0], (long?)a[1]); return Fake.Ok(new SchoolAdminFeeTrendDto()); }),
            });
            return Fake.WithUser(new DashboardController(Fake.Of<ISchoolAdminDashboardService>(), trends, Fake.Of<ISchoolAdminAlertsService>(), Fake.Of<ISchoolAdminListsService>()), user);
        }

        [Fact]
        public async Task School_Admin_gets_both_trends_and_the_service_is_called_with_the_token_school_and_the_asked_year()
        {
            (string? School, long? Year) seen = default;
            var c = Make(Fake.User("SCH-A", 1, "School Admin"), out _, (s, y) => seen = (s, y));
            Assert.Equal(200, Fake.Code(await c.AttendanceTrend(7, default)));
            Assert.Equal(("SCH-A", (long?)7), seen);
            Assert.Equal(200, Fake.Code(await c.FeeTrend(null, default)));
            Assert.Equal(("SCH-A", (long?)null), seen);
        }

        [Theory]
        [InlineData("Principal")] [InlineData("Accountant")] [InlineData("Teacher")] [InlineData("Admission Staff")] [InlineData("Student")]
        [InlineData("Guardian")] [InlineData("Driver")] [InlineData("Super Admin")]
        public async Task Every_other_role_gets_403_and_neither_trend_is_computed(string role)
        {
            var c = Make(Fake.User("SCH-A", 1, role), out var trends);
            Assert.Equal(403, Fake.Code(await c.AttendanceTrend(null, default)));
            Assert.Equal(403, Fake.Code(await c.FeeTrend(null, default)));
            Assert.Empty(Fake.ProxyOf(trends).Calls);
        }
    }

    /// <summary>The trend service on fake repositories: the rules, the empty cases and the edge cases.</summary>
    public class SchoolAdminTrendsServiceTests
    {
        private static readonly DateOnly Today = new(2026, 12, 23);   // a Wednesday
        private static DashboardYearRow Year(DateOnly? start = null, DateOnly? end = null) => new(7, "2026-27", start ?? new DateOnly(2026, 4, 1), end ?? new DateOnly(2027, 3, 31), true, false);

        private static (SchoolAdminTrendsService Svc, Fake.Proxy Repo) Make(DashboardYearRow? year, IEnumerable<SchoolAttendanceDayRow>? marks = null, IEnumerable<HolidayRow>? holidays = null, bool hasFees = true,
            Func<DateTime?, DateTime?, decimal>? collected = null, DashboardYearRow? other = null)
        {
            var repo = Fake.Of<ISchoolAdminDashboardRepository>(new()
            {
                ["ActiveStatusIdAsync"] = 5,
                ["CurrentYearAsync"] = year,
                ["YearAsync"] = (Func<object?[], object?>)(a => (long)a[1]! == 7 ? year : (long)a[1]! == 99 ? other : null),
                ["HasFeeItemsAsync"] = hasFees,
                ["CollectedAsync"] = (Func<object?[], object?>)(a => (collected ?? ((_, _) => 0m))((DateTime?)a[2], (DateTime?)a[3])),
            });
            var attendance = Fake.Of<ISchoolDashboardRepository>(new() { ["GetAttendanceByDayAsync"] = (marks ?? Array.Empty<SchoolAttendanceDayRow>()).ToList() });
            var calendar = Fake.Of<IAttendanceRepository>(new() { ["GetHolidaysAsync"] = (holidays ?? Array.Empty<HolidayRow>()).ToList() });
            return (new SchoolAdminTrendsService(repo, attendance, calendar, NullLogger<SchoolAdminTrendsService>.Instance), Fake.ProxyOf(repo));
        }

        // ------------------------------------------------------------------ attendance
        [Fact]
        public async Task Attendance_is_the_last_14_school_days_with_the_average_and_the_days_marked()
        {
            var (svc, _) = Make(Year(), marks: new[] { new SchoolAttendanceDayRow(new DateOnly(2026, 12, 21), 2, 2), new SchoolAttendanceDayRow(new DateOnly(2026, 12, 22), 3, 2) });
            var r = await svc.GetAttendanceTrendAsync("S", null, default, Today);
            Assert.True(r.Status);
            var d = r.Data!;
            Assert.Null(d.EmptyReason);
            Assert.Equal(14, d.Days.Count);
            Assert.Equal(new DateOnly(2026, 12, 8), d.Days[0].Date);
            Assert.Equal(Today, d.Days[^1].Date);
            Assert.DoesNotContain(d.Days, p => p.Date.DayOfWeek == DayOfWeek.Sunday);
            Assert.Equal(2, d.DaysMarked);
            Assert.Equal(80.0m, d.AveragePercent);
            Assert.Null(d.Days[^1].PresentPercent);   // today, not marked yet: a gap, never 0%
            Assert.Equal(66.7m, d.Days.Single(p => p.Date == new DateOnly(2026, 12, 22)).PresentPercent);
        }

        [Fact]
        public async Task Attendance_skips_a_Holiday_event_like_a_Sunday_and_never_draws_it_as_0_percent()
        {
            var (svc, _) = Make(Year(), holidays: new[] { new HolidayRow("Winter break", new DateOnly(2026, 12, 15), new DateOnly(2026, 12, 16)) },
                marks: new[] { new SchoolAttendanceDayRow(new DateOnly(2026, 12, 15), 9, 9) });   // a mark on a holiday is ignored
            var d = (await svc.GetAttendanceTrendAsync("S", null, default, Today)).Data!;
            Assert.Equal(14, d.Days.Count);
            Assert.DoesNotContain(d.Days, p => p.Date == new DateOnly(2026, 12, 15) || p.Date == new DateOnly(2026, 12, 16));
            Assert.Equal(new DateOnly(2026, 12, 5), d.Days[0].Date);
            Assert.Equal(0, d.DaysMarked);
        }

        [Fact]
        public async Task Attendance_with_no_marked_day_has_a_null_average_and_zero_days_marked_not_0_percent()
        {
            var (svc, _) = Make(Year());
            var d = (await svc.GetAttendanceTrendAsync("S", null, default, Today)).Data!;
            Assert.Equal((0, null), (d.DaysMarked, d.AveragePercent));
            Assert.All(d.Days, p => Assert.Null(p.PresentPercent));
            Assert.Null(d.EmptyReason);   // the days are there; the client says "nothing marked yet"
        }

        [Fact]
        public async Task Attendance_of_a_year_that_began_today_is_a_single_day()
        {
            var (svc, _) = Make(Year(start: Today), marks: new[] { new SchoolAttendanceDayRow(Today, 4, 3) });
            var d = (await svc.GetAttendanceTrendAsync("S", null, default, Today)).Data!;
            Assert.Single(d.Days);
            Assert.Equal((1, 75.0m), (d.DaysMarked, d.AveragePercent));
        }

        [Fact]
        public async Task Attendance_stops_at_the_start_of_the_year_so_a_new_year_has_fewer_than_14_days()
        {
            var (svc, _) = Make(Year(start: new DateOnly(2026, 12, 18)));
            var d = (await svc.GetAttendanceTrendAsync("S", null, default, Today)).Data!;
            Assert.Equal(new[] { 18, 19, 21, 22, 23 }, d.Days.Select(p => p.Date.Day));   // 20 Dec is a Sunday
        }

        [Fact]
        public async Task Attendance_says_why_it_is_empty_never_with_invented_zeros()
        {
            var noYear = (await Make(null).Svc.GetAttendanceTrendAsync("S", null, default, Today)).Data!;
            Assert.Equal((TrendEmptyReasons.NoYear, 0), (noYear.EmptyReason, noYear.Days.Count));
            var outside = (await Make(Year(end: new DateOnly(2026, 11, 30))).Svc.GetAttendanceTrendAsync("S", null, default, Today)).Data!;   // today is after the year, as the card says "Not for this year"
            Assert.Equal((TrendEmptyReasons.OutsideYear, 0), (outside.EmptyReason, outside.Days.Count));
            var before = (await Make(Year(start: new DateOnly(2027, 4, 1), end: new DateOnly(2028, 3, 31))).Svc.GetAttendanceTrendAsync("S", null, default, Today)).Data!;
            Assert.Equal(TrendEmptyReasons.OutsideYear, before.EmptyReason);
        }

        // ------------------------------------------------------------------ fees
        [Fact]
        public async Task Fees_are_the_last_6_months_of_the_viewed_year_with_the_current_month_marked()
        {
            var (svc, _) = Make(Year(), collected: (from, to) => 100);
            var d = (await svc.GetFeeTrendAsync("S", null, default, Today)).Data!;
            Assert.Equal(new[] { "Jul 2026", "Aug 2026", "Sep 2026", "Oct 2026", "Nov 2026", "Dec 2026" }, d.Months.Select(m => m.Label));
            Assert.Equal(new[] { false, false, false, false, false, true }, d.Months.Select(m => m.IsCurrent));
            Assert.Equal(new DateOnly(2026, 12, 1), d.ViewedMonth);
        }

        [Fact]
        public async Task Fees_leave_out_months_before_the_year_started_instead_of_drawing_zero_bars()
        {
            var (svc, _) = Make(Year(start: new DateOnly(2026, 10, 15)), collected: (_, _) => 0);
            var d = (await svc.GetFeeTrendAsync("S", null, default, Today)).Data!;
            Assert.Equal(new[] { "Oct 2026", "Nov 2026", "Dec 2026" }, d.Months.Select(m => m.Label));
        }

        [Fact]
        public async Task Fees_after_the_year_ended_show_its_last_month_as_the_highlighted_one()
        {
            var (svc, _) = Make(Year(), collected: (_, _) => 1);
            var d = (await svc.GetFeeTrendAsync("S", null, default, new DateOnly(2027, 6, 10))).Data!;
            Assert.Equal(new DateOnly(2027, 3, 1), d.ViewedMonth);
            Assert.Equal("Mar 2027", d.Months[^1].Label);
            Assert.True(d.Months[^1].IsCurrent);
        }

        [Fact]
        public async Task The_highlighted_bar_is_the_Fee_Collected_cards_figure_to_the_cent_in_every_month_shape()
        {
            // a "collected" that is a pure function of the window, so any difference in the window shows up as a difference in the figure
            static decimal Window(DateTime? from, DateTime? to) => from == null || to == null ? 0 : (decimal)(to.Value - from.Value).TotalMinutes;
            foreach (var today in new[] { Today, new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 31), new DateOnly(2027, 6, 10), new DateOnly(2026, 4, 1) })
            {
                var repo = Fake.Of<ISchoolAdminDashboardRepository>(new()
                {
                    ["ActiveStatusIdAsync"] = 5, ["CurrentYearAsync"] = Year(), ["HasFeeItemsAsync"] = true, ["EnrolledStudentsAsync"] = 3,
                    ["FeeMonthAsync"] = new DashboardFeeMonthRow(0, 0, 0m), ["EmployeesAsync"] = new DashboardEmployeeRow(0, 0, 0, 0, 0),
                    ["CollectedAsync"] = (Func<object?[], object?>)(a => Window((DateTime?)a[2], (DateTime?)a[3])),
                });
                var attendance = Fake.Of<ISchoolDashboardRepository>(new() { ["GetAttendanceByDayAsync"] = new List<SchoolAttendanceDayRow>() });
                var card = (await new SchoolAdminDashboardService(repo, attendance, NullLogger<SchoolAdminDashboardService>.Instance).GetAsync("S", default, today)).Data!;
                var trends = new SchoolAdminTrendsService(repo, attendance, Fake.Of<IAttendanceRepository>(new() { ["GetHolidaysAsync"] = new List<HolidayRow>() }), NullLogger<SchoolAdminTrendsService>.Instance);
                var chart = (await trends.GetFeeTrendAsync("S", null, default, today)).Data!;
                Assert.Equal(card.FeeCollectedThisMonth, chart.Months.Single(m => m.IsCurrent).Amount);
                Assert.Equal(card.MonthStart, chart.ViewedMonth);
            }
        }

        [Fact]
        public async Task Fees_with_no_fee_setup_say_so_and_draw_nothing()
        {
            var d = (await Make(Year(), hasFees: false).Svc.GetFeeTrendAsync("S", null, default, Today)).Data!;
            Assert.Equal((TrendEmptyReasons.NoFeeSetup, 0), (d.EmptyReason, d.Months.Count));
            var none = (await Make(null).Svc.GetFeeTrendAsync("S", null, default, Today)).Data!;
            Assert.Equal(TrendEmptyReasons.NoYear, none.EmptyReason);
        }

        // ------------------------------------------------------------------ both
        [Fact]
        public async Task No_school_is_a_400_a_foreign_year_a_404_and_a_failure_a_safe_500()
        {
            var (svc, _) = Make(Year());
            Assert.Equal(400, (await svc.GetAttendanceTrendAsync(null, null, default, Today)).StatusCode);
            Assert.Equal(400, (await svc.GetFeeTrendAsync(" ", null, default, Today)).StatusCode);
            Assert.Equal(404, (await svc.GetAttendanceTrendAsync("S", 12345, default, Today)).StatusCode);   // another school's (or no) year
            Assert.Equal(404, (await svc.GetFeeTrendAsync("S", 12345, default, Today)).StatusCode);

            var boom = new SchoolAdminTrendsService(Fake.Of<ISchoolAdminDashboardRepository>(new() { ["ActiveStatusIdAsync"] = new InvalidOperationException("boom") }), Fake.Of<ISchoolDashboardRepository>(), Fake.Of<IAttendanceRepository>(), NullLogger<SchoolAdminTrendsService>.Instance);
            foreach (var failed in new[] { (await boom.GetAttendanceTrendAsync("S", null, default, Today)).StatusCode, (await boom.GetFeeTrendAsync("S", null, default, Today)).StatusCode }) Assert.Equal(500, failed);
            var msg = (await boom.GetFeeTrendAsync("S", null, default, Today)).Message;
            Assert.DoesNotContain("boom", msg);
        }

        [Fact]
        public async Task The_year_asked_for_is_the_year_shown()
        {
            var other = new DashboardYearRow(99, "2025-26", new DateOnly(2025, 4, 1), new DateOnly(2026, 3, 31), false, true);
            var (svc, _) = Make(Year(), other: other);
            var d = (await svc.GetFeeTrendAsync("S", 99, default, Today)).Data!;
            Assert.Equal("2025-26", d.Session!.Name);
            Assert.Equal(new DateOnly(2026, 3, 1), d.ViewedMonth);   // today is after that closed year: its last month
        }

        [Fact]
        public void The_response_shapes_carry_no_salary_or_personal_field()
        {
            foreach (var type in new[] { typeof(SchoolAdminAttendanceTrendDto), typeof(SchoolAdminFeeTrendDto), typeof(SchoolAdminFeeTrendMonthDto), typeof(AttendanceTrendPointDto) })
                Assert.DoesNotContain(type.GetProperties(), p => System.Text.RegularExpressions.Regex.IsMatch(p.Name, "salary|payroll|name$|phone|aadhaar|email", System.Text.RegularExpressions.RegexOptions.IgnoreCase));
        }
    }

    /// <summary>The trend queries on a real PostgreSQL schema built from the EF model (SMSS_ALERT_MODEL_CONN, a SCRATCH database): the tenant, the year, void and day-edge rules, and the card agreeing with the chart.</summary>
    public class SchoolAdminTrendsDbTests
    {
        private static string Conn => Environment.GetEnvironmentVariable(AlertModelFactAttribute.Variable)! + ";Options=-c session_replication_role=replica";
        private static dbContext Ctx() => new(new DbContextOptionsBuilder<dbContext>().UseNpgsql(Conn).Options);
        private static readonly DateOnly Today = new(2026, 12, 23);

        private sealed class Seed : IAsyncDisposable
        {
            public readonly string School = "SC" + Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();
            public long Year, OldYear, Present, Absent, HolidayCategory;
            public int Active;
            private readonly NpgsqlConnection _c = new(Conn);
            private int _n;
            public async Task StartAsync()
            {
                await _c.OpenAsync();
                Active = (int)await Lookup("select sid from lut_status where sname='Active' and stype='general status' limit 1", "insert into lut_status(sname,stype,isactive) values ('Active','general status',true) returning sid");
                Present = await Lookup("select attendance_status_id from lut_attendance_status where status_code='PRESENT' limit 1", "insert into lut_attendance_status(status_code,status_name,is_active,created_at,updated_at) values ('PRESENT','Present',true,now(),now()) returning attendance_status_id");
                Absent = await Lookup("select attendance_status_id from lut_attendance_status where status_code='ABSENT' limit 1", "insert into lut_attendance_status(status_code,status_name,is_active,created_at,updated_at) values ('ABSENT','Absent',true,now(),now()) returning attendance_status_id");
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

            /// <summary>One installment of the student's fee item in the given year; returns its due id.</summary>
            public async Task<long> Due(string student, long year, decimal amount)
            {
                var item = await Insert($"insert into tb_student_fee_items(student_id,school_id,academic_year_id,fee_type_id,frequency_id,installment_plan,base_amount,concession_amount,net_amount,source,is_applicable,isactive,created_at,updated_at) values ('{student}','{School}',{year},1,1,'NONE',0,0,0,'AUTO',true,true,now(),now()) returning student_fee_item_id");
                return await Insert($"insert into tb_student_fee_dues(student_fee_item_id,student_id,school_id,due_date,amount_due,amount_paid,source,created_at,updated_at) values ({item},'{student}','{School}','2026-12-10',{amount},0,'AUTO',now(),now()) returning fee_due_id");
            }

            /// <summary>A payment at the given UTC instant allocated to a due: cash = allocated - discount.</summary>
            public async Task Pay(string student, long due, string utc, decimal allocated, decimal discount = 0, string status = "Active")
            {
                var n = Interlocked.Increment(ref _receiptNo);
                var pid = await Insert($@"insert into tb_fee_payments(student_id,school_id,payment_date,amount,fee_amount,tax_amount,concession_amount,late_fee_amount,late_fee_tax_amount,payment_mode,receipt_number,status,created_at,updated_at)
                                          values ('{student}','{School}','{utc}+00',{allocated},{allocated},0,{discount},0,0,'Cash','RCP-{n}','{status}',now(),now()) returning payment_id");
                await Exec($"insert into tb_fee_payment_allocations(payment_id,fee_due_id,allocated_amount,concession_amount,fee_type_name_snapshot,created_at) values ({pid},{due},{allocated},{discount},'Tuition',now())");
            }
            private static int _receiptNo;

            public async Task Mark(string date, bool present, long? yearId = null)
            {
                var student = await Student();
                await Exec($"insert into tb_student_attendance(school_id,academic_year_id,section_id,class_id,student_id,attendance_date,attendance_status_id,marked_by,marked_at,created_at,updated_at) values ('{School}',{yearId ?? Year},1,1,'{student}','{date}',{(present ? Present : Absent)},1,now(),now(),now())");
            }

            public Task Holiday(string from, string to) =>
                Exec($"insert into tb_school_events(school_id,academic_year_id,event_title,start_date,end_date,is_all_day,event_category_id,created_by,status_id,created_at,updated_at) values ('{School}',{Year},'Break','{from}','{to}',true,{HolidayCategory},1,{Active},now(),now())");

            public async ValueTask DisposeAsync() => await _c.DisposeAsync();
        }

        private static SchoolAdminTrendsService Trends(dbContext db) => new(new SchoolAdminDashboardRepository(db), new SchoolDashboardRepository(db), new AttendanceRepository(db), NullLogger<SchoolAdminTrendsService>.Instance);

        [AlertModelFact]
        public async Task The_fee_chart_counts_cash_of_the_viewed_year_only_by_India_month_and_its_current_bar_is_the_cards_figure()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();   // another school: its money must never show up
            var stu = await s.Student(); var due = await s.Due(stu, s.Year, 100000); var oldDue = await s.Due(stu, s.OldYear, 100000);
            await s.Pay(stu, due, "2026-12-10 10:00:00", 1000);                         // December
            await s.Pay(stu, due, "2026-12-23 08:00:00", 500, discount: 100);           // December: cash is 400, the discount is not cash
            await s.Pay(stu, due, "2026-12-23 20:00:00", 9999);                         // 24 Dec 01:30 India time: after today, not December-to-date
            await s.Pay(stu, due, "2026-11-30 19:00:00", 250);                          // 1 Dec 00:30 India time: December
            await s.Pay(stu, due, "2026-11-30 17:00:00", 300);                          // 30 Nov 22:30 India time: November
            await s.Pay(stu, due, "2026-10-05 10:00:00", 700);                          // October
            await s.Pay(stu, due, "2026-12-10 10:00:00", 4444, status: "Voided");       // voided: in no figure
            await s.Pay(stu, oldDue, "2026-12-10 10:00:00", 8888);                      // an installment of the PREVIOUS year: not this year's
            var theirs = await other.Student(); var theirDue = await other.Due(theirs, other.Year, 100000);
            await other.Pay(theirs, theirDue, "2026-12-10 10:00:00", 7777);

            await using var db = Ctx();
            var chart = (await Trends(db).GetFeeTrendAsync(s.School, null, default, Today)).Data!;
            Assert.Equal(new[] { "Jul 2026", "Aug 2026", "Sep 2026", "Oct 2026", "Nov 2026", "Dec 2026" }, chart.Months.Select(m => m.Label));
            Assert.Equal(new[] { 0m, 0m, 0m, 700m, 300m, 1650m }, chart.Months.Select(m => m.Amount));   // 1000 + 400 + 250
            var card = (await new SchoolAdminDashboardService(new SchoolAdminDashboardRepository(db), new SchoolDashboardRepository(db), NullLogger<SchoolAdminDashboardService>.Instance).GetAsync(s.School, default, Today)).Data!;
            Assert.Equal(1650m, card.FeeCollectedThisMonth);
            Assert.Equal(card.FeeCollectedThisMonth, chart.Months.Single(m => m.IsCurrent).Amount);

            var theirChart = (await Trends(db).GetFeeTrendAsync(other.School, null, default, Today)).Data!;
            Assert.Equal(7777m, theirChart.Months.Single(m => m.IsCurrent).Amount);
            Assert.Equal(new[] { 0m, 0m, 0m, 0m, 0m, 7777m }, theirChart.Months.Select(m => m.Amount));
        }

        [AlertModelFact]
        public async Task The_attendance_chart_counts_this_school_only_skips_Sundays_and_holidays_and_pools_the_average()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();
            await s.Mark("2026-12-22", true); await s.Mark("2026-12-22", true); await s.Mark("2026-12-22", false);   // Tue: 2 of 3
            await s.Mark("2026-12-21", true); await s.Mark("2026-12-21", true);                                      // Mon: 2 of 2
            await s.Mark("2026-12-20", true);                                                                         // Sunday: ignored
            await s.Holiday("2026-12-18", "2026-12-19");
            await s.Mark("2026-12-18", false);                                                                        // a mark on a holiday: ignored
            await other.Mark("2026-12-22", false); await other.Mark("2026-12-23", false);                            // another school

            await using var db = Ctx();
            var d = (await Trends(db).GetAttendanceTrendAsync(s.School, null, default, Today)).Data!;
            Assert.Equal(14, d.Days.Count);
            Assert.DoesNotContain(d.Days, p => p.Date.DayOfWeek == DayOfWeek.Sunday || p.Date == new DateOnly(2026, 12, 18) || p.Date == new DateOnly(2026, 12, 19));
            Assert.Equal((2, 80.0m), (d.DaysMarked, d.AveragePercent));
            Assert.Equal(new decimal?[] { 100.0m, 66.7m, null }, d.Days.TakeLast(3).Select(p => p.PresentPercent));   // Mon, Tue, today (not marked yet)

            var theirs = (await Trends(db).GetAttendanceTrendAsync(other.School, null, default, Today)).Data!;
            Assert.Equal((2, 0.0m), (theirs.DaysMarked, theirs.AveragePercent));   // their own two absent marks, none of ours
        }

        [AlertModelFact]
        public async Task A_school_with_a_year_but_nothing_yet_gets_gaps_and_zero_bars_only_where_the_fee_setup_exists()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var db = Ctx();
            var att = (await Trends(db).GetAttendanceTrendAsync(s.School, null, default, Today)).Data!;
            Assert.Equal((14, 0, null), (att.Days.Count, att.DaysMarked, att.AveragePercent));
            var noFees = (await Trends(db).GetFeeTrendAsync(s.School, null, default, Today)).Data!;
            Assert.Equal(TrendEmptyReasons.NoFeeSetup, noFees.EmptyReason);

            var stu = await s.Student(); await s.Due(stu, s.Year, 1000);   // a fee setup, but nobody has paid
            var chart = (await Trends(db).GetFeeTrendAsync(s.School, null, default, Today)).Data!;
            Assert.Null(chart.EmptyReason);
            Assert.All(chart.Months, m => Assert.Equal(0m, m.Amount));   // a real zero: fees exist, nothing was paid
        }

        [AlertModelFact]
        public async Task Asking_for_another_schools_year_is_a_404()
        {
            await using var s = new Seed(); await s.StartAsync();
            await using var other = new Seed(); await other.StartAsync();
            await using var db = Ctx();
            Assert.Equal(404, (await Trends(db).GetAttendanceTrendAsync(s.School, other.Year, default, Today)).StatusCode);
            Assert.Equal(404, (await Trends(db).GetFeeTrendAsync(s.School, other.Year, default, Today)).StatusCode);
        }
    }
}
