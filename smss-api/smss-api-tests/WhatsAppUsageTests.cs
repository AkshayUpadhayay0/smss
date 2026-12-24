using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Abstractions;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using smss_api.Controllers;
using smss_api.Helpers;
using smss_api_db_layer.context;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_db_layer.repository;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>WhatsApp message counts: who may read them, which school, what the answer holds and where a month starts (no database).</summary>
    public class WhatsAppUsageTests
    {
        private sealed class At : TimeProvider
        {
            public DateTimeOffset Now;
            public override DateTimeOffset GetUtcNow() => Now;
        }

        private static DashboardController Admin(ClaimsPrincipal user) =>
            Fake.WithUser(new DashboardController(Fake.Of<ISchoolAdminDashboardService>(), Fake.Of<ISchoolAdminTrendsService>(), Fake.Of<ISchoolAdminAlertsService>(), Fake.Of<ISchoolAdminListsService>()), user);

        private static IWhatsAppUsageService Svc(List<string?> asked) =>
            Fake.Of<IWhatsAppUsageService>(new() { ["GetAsync"] = (Func<object?[], object?>)(a => { asked.Add((string?)a[0]); return Fake.Ok(new WhatsAppUsageDto()); }) });

        [Fact]
        public async Task The_School_Admin_gets_the_counts_of_the_token_school()
        {
            var asked = new List<string?>();
            Assert.Equal(200, Fake.Code(await Admin(Fake.User("SCH-A", 1, "School Admin")).WhatsAppUsage(Svc(asked), default)));
            Assert.Equal(new[] { "SCH-A" }, asked);
            Assert.DoesNotContain(typeof(DashboardController).GetMethod(nameof(DashboardController.WhatsAppUsage))!.GetParameters(), p => p.ParameterType == typeof(string));   // no school can be asked for
        }

        [Theory]
        [InlineData("Super Admin")] [InlineData("Principal")] [InlineData("Teacher")] [InlineData("Accountant")] [InlineData("Admission Staff")]
        [InlineData("Store Keeper")] [InlineData("Driver")] [InlineData("Student")] [InlineData("Guardian")]
        public async Task Every_other_role_gets_403_from_the_school_action_and_nothing_is_read(string role)
        {
            var asked = new List<string?>();
            Assert.Equal(403, Fake.Code(await Admin(Fake.User("SCH-A", 1, role)).WhatsAppUsage(Svc(asked), default)));
            Assert.Empty(asked);
        }

        [Theory]
        [InlineData("School Admin")] [InlineData("Principal")] [InlineData("Teacher")] [InlineData("Accountant")] [InlineData("Admission Staff")]
        [InlineData("Store Keeper")] [InlineData("Driver")] [InlineData("Student")] [InlineData("Guardian")]
        public void Only_the_Super_Admin_passes_the_filter_of_the_by_school_action(string role)
        {
            Assert.NotEmpty(typeof(SchoolWhatsAppUsageController).GetCustomAttributes(typeof(SuperAdminOnlyAttribute), true));
            Assert.Equal(403, Filter(role));
            Assert.Null(Filter("Super Admin"));

            static int? Filter(string role)
            {
                var http = new DefaultHttpContext { User = Fake.User("SCH-A", 5, role) };
                var ctx = new AuthorizationFilterContext(new ActionContext(http, new RouteData(), new ActionDescriptor()), new List<IFilterMetadata>());
                new SuperAdminOnlyAttribute().OnAuthorization(ctx);
                return (ctx.Result as ObjectResult)?.StatusCode;
            }
        }

        [Fact]
        public async Task The_Super_Admin_action_asks_for_the_route_school()
        {
            var asked = new List<string?>();
            var c = Fake.WithUser(new SchoolWhatsAppUsageController(Svc(asked)), Fake.User(null, 5, "Super Admin"));
            Assert.Equal(200, Fake.Code(await c.Usage("SCH-B", default)));
            Assert.Equal(new[] { "SCH-B" }, asked);
        }

        [Fact]
        public void Neither_action_is_locked_by_a_feature()
        {
            Assert.Empty(typeof(SchoolWhatsAppUsageController).GetCustomAttributes(typeof(RequireFeatureAttribute), true));
            Assert.Empty(typeof(DashboardController).GetMethod(nameof(DashboardController.WhatsAppUsage))!.GetCustomAttributes(typeof(RequireFeatureAttribute), true));
        }

        [Fact]
        public void The_answer_holds_counts_and_purpose_codes_only()
        {
            var dto = new WhatsAppUsageDto { AllTime = new() { ByPurpose = { new() { Purpose = "ABSENT_ALERT", Sent = 1 } } } };
            var names = new SortedSet<string>(StringComparer.Ordinal);
            Walk(JsonDocument.Parse(JsonSerializer.Serialize(dto, new JsonSerializerOptions(JsonSerializerDefaults.Web))).RootElement);
            Assert.Equal(new[] { "allTime", "byPurpose", "delivered", "failed", "lastMonth", "lastMonthStart", "purpose", "read", "sendingEnabled", "sent", "thisMonth", "thisMonthStart" }, names);

            void Walk(JsonElement e)
            {
                if (e.ValueKind == JsonValueKind.Object) foreach (var p in e.EnumerateObject()) { names.Add(p.Name); Walk(p.Value); }
                else if (e.ValueKind == JsonValueKind.Array) foreach (var i in e.EnumerateArray()) Walk(i);
            }
        }

        private static WhatsAppUsageService Service(IWhatsAppUsageRepository repo, DateTimeOffset? now = null, WhatsAppOptions? options = null) =>
            new(repo, Microsoft.Extensions.Options.Options.Create(options ?? new WhatsAppOptions()), new At { Now = now ?? new DateTimeOffset(2026, 12, 24, 6, 0, 0, TimeSpan.Zero) }, NullLogger<WhatsAppUsageService>.Instance);

        private static IWhatsAppUsageRepository Repo(List<WhatsAppUsageRow>? rows = null, Action<DateTime, DateTime>? seen = null) => Fake.Of<IWhatsAppUsageRepository>(new()
        {
            ["SchoolExistsAsync"] = true,
            ["CountAsync"] = (Func<object?[], object?>)(a => { seen?.Invoke((DateTime)a[1]!, (DateTime)a[2]!); return rows ?? new List<WhatsAppUsageRow>(); }),
        });

        [Theory]
        // 30 Nov 23:59:59 IST is still November; one second later it is December (18:30 UTC is midnight in India)
        [InlineData("2026-11-30T18:29:59Z", "2026-11-01", "2026-10-31T18:30:00Z", "2026-09-30T18:30:00Z")]
        [InlineData("2026-11-30T18:30:00Z", "2026-12-01", "2026-11-30T18:30:00Z", "2026-10-31T18:30:00Z")]
        [InlineData("2026-12-31T18:30:00Z", "2027-01-01", "2026-12-31T18:30:00Z", "2026-11-30T18:30:00Z")]
        public async Task A_month_starts_at_midnight_in_India(string now, string month, string thisUtc, string lastUtc)
        {
            (DateTime This, DateTime Last) seen = default;
            var r = await Service(Repo(seen: (t, l) => seen = (t, l)), DateTimeOffset.Parse(now)).GetAsync("S", default);
            Assert.Equal(DateOnly.Parse(month), r.Data!.ThisMonthStart);
            Assert.Equal(DateOnly.Parse(month).AddMonths(-1), r.Data.LastMonthStart);
            Assert.Equal((DateTimeOffset.Parse(thisUtc).UtcDateTime, DateTimeOffset.Parse(lastUtc).UtcDateTime), seen);
        }

        [Fact]
        public async Task No_messages_is_zeros_and_an_empty_breakdown()
        {
            var r = await Service(Repo()).GetAsync("S", default);
            Assert.True(r.Status);
            foreach (var p in new[] { r.Data!.ThisMonth, r.Data.LastMonth, r.Data.AllTime })
            {
                Assert.Equal((0, 0, 0, 0), (p.Sent, p.Delivered, p.Read, p.Failed));
                Assert.Empty(p.ByPurpose);
            }
        }

        [Fact]
        public async Task All_time_adds_the_buckets_and_a_purpose_with_nothing_sent_or_failed_is_left_out()
        {
            WhatsAppUsageRow Row(string purpose, int bucket, int sent, int failed) => new() { Purpose = purpose, Bucket = bucket, Sent = sent, Delivered = sent, Failed = failed };
            var r = await Service(Repo(new() { Row("A", 0, 2, 1), Row("B", 0, 0, 0), Row("A", 1, 3, 0), Row("A", 2, 5, 2), Row("C", 2, 20, 0) })).GetAsync("S", default);
            Assert.Equal((2, 1), (r.Data!.ThisMonth.Sent, r.Data.ThisMonth.Failed));
            Assert.Equal(new[] { "A" }, r.Data.ThisMonth.ByPurpose.Select(p => p.Purpose));
            Assert.Equal((3, 0), (r.Data.LastMonth.Sent, r.Data.LastMonth.Failed));
            Assert.Equal((30, 30, 3), (r.Data.AllTime.Sent, r.Data.AllTime.Delivered, r.Data.AllTime.Failed));
            Assert.Equal(new[] { "C", "A" }, r.Data.AllTime.ByPurpose.Select(p => p.Purpose));
        }

        [Fact]
        public async Task It_says_whether_WhatsApp_sending_is_on()
        {
            Assert.False((await Service(Repo()).GetAsync("S", default)).Data!.SendingEnabled);
            var on = new WhatsAppOptions { Enabled = true, Sender = "Cloud", AccessToken = "x", PhoneNumberId = "12345" };
            Assert.True((await Service(Repo(), options: on).GetAsync("S", default)).Data!.SendingEnabled);
        }

        [Fact]
        public async Task A_missing_school_is_400_an_unknown_one_404_and_a_failure_a_safe_500()
        {
            var untouched = Repo();
            Assert.Equal(400, (await Service(untouched).GetAsync(null, default)).StatusCode);
            Assert.Empty(Fake.ProxyOf(untouched).Calls);
            var unknown = Fake.Of<IWhatsAppUsageRepository>(new() { ["SchoolExistsAsync"] = false });
            Assert.Equal(404, (await Service(unknown).GetAsync("NOPE", default)).StatusCode);
            var broken = Fake.Of<IWhatsAppUsageRepository>(new() { ["SchoolExistsAsync"] = new InvalidOperationException("boom password=secret") });
            var failed = await Service(broken).GetAsync("S", default);
            Assert.Equal(500, failed.StatusCode);
            Assert.DoesNotContain("boom", failed.Message);
            Assert.Null(failed.Data);
        }

        /// <summary>One absent student; the earlier attempt's row cannot be read.</summary>
        private sealed class UnreadableRepo : IParentAlertRepository
        {
            private static TbSchoolNotificationSettings On() => new() { SchoolId = "S", AbsentAlertEnabled = true, AbsentAlertSendTime = new TimeOnly(0, 0) };
            public bool Asked;
            public Task<List<TbSchoolNotificationSettings>> GetAbsentEnabledSettingsAsync(CancellationToken ct) => Task.FromResult(new List<TbSchoolNotificationSettings> { On() });
            public Task<TbSchoolNotificationSettings?> GetSettingsForUpdateAsync(string schoolId, CancellationToken ct) => Task.FromResult<TbSchoolNotificationSettings?>(On());
            public Task<List<TbSchoolNotificationSettings>> GetFeeDueEnabledSettingsAsync(CancellationToken ct) => Task.FromResult(new List<TbSchoolNotificationSettings>());
            public Task<long?> GetCurrentAcademicYearIdAsync(string schoolId, CancellationToken ct) => Task.FromResult<long?>(1);
            public Task<int?> GetActiveStatusIdAsync(CancellationToken ct) => Task.FromResult<int?>(1);
            public Task<string?> GetSchoolNameAsync(string schoolId, CancellationToken ct) => Task.FromResult<string?>("Test school");
            public Task<List<AlertCandidate>> GetAbsentCandidatesAsync(string schoolId, DateOnly date, short maxAttempts, int take, CancellationToken ct) =>
                Task.FromResult(new List<AlertCandidate> { new("S1", "Ravi", null, "Rao", new AlertGuardianRow(7, "Asha", "Rao", "9876543210", DateTime.UtcNow, 1, null)) });
            public Task<List<FeeDueCandidate>> GetFeeDueCandidatesAsync(string schoolId, long academicYearId, DateOnly monthStart, DateOnly monthEnd, short maxAttempts, bool retryOnly, int take, CancellationToken ct) => Task.FromResult(new List<FeeDueCandidate>());
            public Task<long?> ClaimAsync(string schoolId, string studentId, long? guardianId, string alertType, DateOnly periodKey, string initialStatus, string? skipReason, short maxAttempts, CancellationToken ct) => Task.FromResult<long?>(5);
            public Task<long?> GetDeliveryIdAsync(string schoolId, long alertId, CancellationToken ct) { Asked = true; throw new InvalidOperationException("boom"); }
            public Task CompleteAsync(long alertId, string status, string? skipReason, long? deliveryId, CancellationToken ct) => Task.CompletedTask;
            public Task<int> SaveChangesAsync(CancellationToken ct) => Task.FromResult(0);
            public void ClearTracking() { }
        }

        /// <summary>The retry link is bookkeeping only: if the earlier row cannot be read the notice still goes, once.</summary>
        [Fact]
        public async Task A_notice_is_still_sent_when_the_earlier_attempt_cannot_be_read()
        {
            var sent = new List<ParentMessage>();
            var repo = new UnreadableRepo();
            var dispatcher = Fake.Of<IParentMessageDispatcher>(new()
            {
                ["SendAsync"] = (Func<object?[], object?>)(a => { sent.Add((ParentMessage)a[0]!); return (IReadOnlyList<DeliveryOutcome>)new[] { new DeliveryOutcome(1, "WHATSAPP", "SENT", null) }; }),
            });
            var result = await new ParentAlertService(repo, dispatcher, Microsoft.Extensions.Options.Options.Create(new ParentNoticesOptions { Enabled = true }),
                new At { Now = new DateTimeOffset(2026, 12, 23, 6, 0, 0, TimeSpan.Zero) }, NullLogger<ParentAlertService>.Instance).RunTickAsync(default);
            Assert.Equal(1, result.Sent);
            Assert.Null(Assert.Single(sent).ResendOfDeliveryId);
            Assert.True(repo.Asked);
        }
    }

    /// <summary>
    /// The count query and the retry chain on a real PostgreSQL (SMSS_ALERT_MODEL_CONN, a SCRATCH database): the real notice job, dispatcher and repositories, with only the WhatsApp sender faked.
    /// Rows are inserted with foreign-key checks off; every test uses its own school.
    /// </summary>
    public class WhatsAppUsageDbTests
    {
        private static string Conn => Environment.GetEnvironmentVariable(AlertModelFactAttribute.Variable)! + ";Options=-c session_replication_role=replica";
        private static dbContext Ctx() => new(new DbContextOptionsBuilder<dbContext>().UseNpgsql(Conn).Options);
        private static readonly DateTime ThisUtc = new(2026, 11, 30, 18, 30, 0, DateTimeKind.Utc), LastUtc = new(2026, 10, 31, 18, 30, 0, DateTimeKind.Utc);

        private sealed class At : TimeProvider { public override DateTimeOffset GetUtcNow() => new(2026, 12, 23, 6, 0, 0, TimeSpan.Zero); }

        private sealed class Sender : IWhatsAppSender
        {
            public readonly List<WhatsAppMessage> Sent = new();
            public Func<WhatsAppMessage, bool> Succeeds = _ => true;
            public Task<WhatsAppSendResult> SendAsync(WhatsAppMessage m, CancellationToken ct)
            {
                Sent.Add(m);
                return Task.FromResult(Succeeds(m) ? new WhatsAppSendResult(true, "CLOUD", "wamid." + Guid.NewGuid().ToString("N"), null, null) : new WhatsAppSendResult(false, "CLOUD", null, "TIMEOUT", "no answer"));
            }
        }

        private sealed class School : IAsyncDisposable
        {
            public readonly string Id = "WU" + Guid.NewGuid().ToString("N")[..10].ToUpperInvariant();
            private readonly NpgsqlConnection _c = new(Conn);
            private long _year, _active, _absent;
            private int _n;

            public async Task StartAsync()
            {
                await _c.OpenAsync();
                _active = await Scalar("select sid from lut_status where sname='Active' and stype='general status' limit 1") is long a ? a : await Scalar("insert into lut_status(sname,stype,isactive) values ('Active','general status',true) returning sid") as long? ?? 0;
                await Exec($"insert into tb_schools(school_id,school_code,school_name,show_on_website,created_at,updated_at,school_status_id) values ('{Id}','{Id}','Test school',false,now(),now(),{_active})");
            }
            public async Task<int> Exec(string sql) { using var cmd = new NpgsqlCommand(sql, _c); return await cmd.ExecuteNonQueryAsync(); }
            public async Task<object?> Scalar(string sql) { using var cmd = new NpgsqlCommand(sql, _c); var v = await cmd.ExecuteScalarAsync(); return v is DBNull ? null : v is int i ? (long)i : v; }

            /// <summary>One delivery-log row.</summary>
            public async Task<long> Row(string status, string purpose = "ABSENT_ALERT", string channel = "WHATSAPP", DateTime? at = null, long? resendOf = null) => (long)(await Scalar(
                $"insert into tb_message_deliveries(school_id,user_id,template_code,purpose,channel,status,sender_kind,attempts,error_code,resend_of_delivery_id,created_at,updated_at) values ('{Id}',1,'t','{purpose}','{channel}','{status}','CLOUD',1,{(status == "FAILED" ? "'X'" : "null")},{(resendOf?.ToString() ?? "null")},'{(at ?? ThisUtc.AddDays(5)):yyyy-MM-dd HH:mm:ss.ffffff}+00',now()) returning delivery_id"))!;

            public async Task SwitchOnAbsenceNoticesAsync()
            {
                _year = (long)(await Scalar($"insert into tb_academic_years(school_id,year_name,start_date,end_date,is_current,created_at,updated_at) values ('{Id}','2026-27','2026-04-01','2027-03-31',true,now(),now()) returning academic_year_id"))!;
                _absent = (long)(await Scalar($"insert into lut_attendance_status(status_code,status_name,is_active,created_at,updated_at) values ('W{Id[2..8]}','Absent',true,now(),now()) returning attendance_status_id"))!;
                await using var db = Ctx();
                db.Add(new TbSchoolNotificationSettings { SchoolId = Id, AbsentAlertEnabled = true, AbsentAlertSendTime = new TimeOnly(0, 0), CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });
                await db.SaveChangesAsync();
            }

            public async Task<long> Guardian() => (long)(await Scalar($"insert into tb_guardians(school_id,first_name,last_name,relationship,mobile_number,whatsapp_number,status_id,consent_given_at,consent_recorded_by,consent_source,created_at,updated_at) values ('{Id}','Asha','Rao','Mother','9876543210','+919876543210',{_active},now(),1,'MANUAL',now(),now()) returning guardian_id"))!;

            /// <summary>An enrolled student of the guardian, marked absent today.</summary>
            public async Task AbsentStudent(string name, long guardian)
            {
                var id = $"{Id[2..8]}{++_n}";
                await Exec($"insert into tb_students(student_id,school_id,admission_number,first_name,last_name,date_of_birth,admission_type_id,admission_date,status_id,created_at,updated_at) values ('{id}','{Id}','A{id}','{name}','Rao','2015-01-01',1,'2026-04-01',{_active},now(),now())");
                await Exec($"insert into tb_student_enrollments(school_id,student_id,academic_year_id,class_section_id,enrollment_date,admission_type_id,status_id,created_at,updated_at) values ('{Id}','{id}',{_year},1,'2026-04-01',1,{_active},now(),now())");
                await Exec($"insert into tb_student_guardians(student_id,guardian_id,relationship,is_primary,portal_access,is_emergency_contact,can_pickup_student,created_at,updated_at) values ('{id}',{guardian},'Mother',true,true,false,true,now(),now())");
                await Exec($"insert into tb_student_attendance(school_id,academic_year_id,section_id,class_id,student_id,attendance_date,attendance_status_id,marked_by,marked_at,created_at,updated_at) values ('{Id}',{_year},1,1,'{id}','2026-12-23',{_absent},1,now(),now(),now())");
            }

            public async Task<WhatsAppUsagePeriodDto> AllTimeAsync()
            {
                await using var db = Ctx();
                var svc = new WhatsAppUsageService(new WhatsAppUsageRepository(db), Microsoft.Extensions.Options.Options.Create(new WhatsAppOptions()), new At(), NullLogger<WhatsAppUsageService>.Instance);
                return (await svc.GetAsync(Id, default)).Data!.AllTime;
            }

            public async ValueTask DisposeAsync()
            {
                await Exec($"delete from tb_school_notification_settings where school_id = '{Id}'");   // the job visits every school that switched notices on
                await _c.DisposeAsync();
            }
        }

        private static async Task<List<WhatsAppUsageRow>> Count(string school)
        {
            await using var db = Ctx();
            return await new WhatsAppUsageRepository(db).CountAsync(school, ThisUtc, LastUtc, default);
        }

        [AlertModelFact]
        public async Task The_counts_equal_the_rows_by_status_purpose_and_month_with_the_boundary_at_midnight_IST()
        {
            await using var s = new School(); await s.StartAsync();
            foreach (var status in new[] { "SENT", "DELIVERED", "READ", "FAILED", "LOGGED", "SKIPPED" }) await s.Row(status);
            await s.Row("SENT", "STUDENT_ADMITTED", at: ThisUtc);                       // 00:00 IST on 1 December: this month
            await s.Row("SENT", "STUDENT_ADMITTED", at: ThisUtc.AddTicks(-10));         // a microsecond before: last month
            await s.Row("READ", "STUDENT_ADMITTED", at: LastUtc);
            await s.Row("FAILED", "STUDENT_ADMITTED", at: LastUtc.AddTicks(-10));       // earlier
            await s.Row("SENT", channel: "EMAIL");                                      // not WhatsApp

            var rows = (await Count(s.Id)).ToDictionary(r => (r.Purpose, r.Bucket), r => (r.Sent, r.Delivered, r.Read, r.Failed));
            Assert.Equal((3, 2, 1, 1), rows[("ABSENT_ALERT", 0)]);
            Assert.Equal((1, 0, 0, 0), rows[("STUDENT_ADMITTED", 0)]);
            Assert.Equal((2, 1, 1, 0), rows[("STUDENT_ADMITTED", 1)]);
            Assert.Equal((0, 0, 0, 1), rows[("STUDENT_ADMITTED", 2)]);
            Assert.Equal(4, rows.Count);
        }

        [AlertModelFact]
        public async Task Another_schools_rows_are_never_counted_and_a_school_with_none_is_empty()
        {
            await using var mine = new School(); await mine.StartAsync();
            await using var other = new School(); await other.StartAsync();
            var id = await mine.Row("SENT");
            await other.Row("SENT"); await other.Row("FAILED");
            await other.Row("SENT", resendOf: id);     // a foreign row pointing at mine must not hide it
            var row = Assert.Single(await Count(mine.Id));
            Assert.Equal((1, 0), (row.Sent, row.Failed));
            await using var empty = new School(); await empty.StartAsync();
            Assert.Empty(await Count(empty.Id));
        }

        [AlertModelFact]
        public async Task A_chain_counts_once_by_its_latest_attempt()
        {
            await using var s = new School(); await s.StartAsync();
            var first = await s.Row("FAILED");
            var second = await s.Row("FAILED", resendOf: first);
            await s.Row("SKIPPED", resendOf: second);          // the latest attempt was skipped: neither sent nor failed
            Assert.Equal((0, 0), ((await s.AllTimeAsync()).Sent, (await s.AllTimeAsync()).Failed));
        }

        private static async Task<ParentAlertTickResult> Tick(IWhatsAppSender sender)
        {
            await using var db = Ctx();
            var dispatcher = new ParentMessageDispatcher(new MessagingRepository(db), Fake.Of<ISchoolWhatsAppSenderRepository>(), sender, Fake.Of<INotificationService>(), NullLogger<ParentMessageDispatcher>.Instance);
            var service = new ParentAlertService(new ParentAlertRepository(db), dispatcher, Microsoft.Extensions.Options.Options.Create(new ParentNoticesOptions { Enabled = true }), new At(), NullLogger<ParentAlertService>.Instance);
            return await service.RunTickAsync(default);
        }

        [AlertModelFact]
        public async Task A_notice_that_fails_twice_and_then_succeeds_is_1_sent_and_0_failed()
        {
            await using var s = new School(); await s.StartAsync(); await s.SwitchOnAbsenceNoticesAsync();
            await s.AbsentStudent("Ravi", await s.Guardian());
            var sender = new Sender();
            sender.Succeeds = _ => sender.Sent.Count >= 3;
            for (var i = 0; i < 4; i++) await Tick(sender);
            Assert.Equal(3, sender.Sent.Count);
            Assert.Equal(3L, await s.Scalar($"select count(*) from tb_message_deliveries where school_id = '{s.Id}'"));
            Assert.Equal(2L, await s.Scalar($"select count(*) from tb_message_deliveries where school_id = '{s.Id}' and resend_of_delivery_id is not null"));
            var all = await s.AllTimeAsync();
            Assert.Equal((1, 0), (all.Sent, all.Failed));
        }

        [AlertModelFact]
        public async Task A_notice_that_fails_all_3_attempts_is_1_failed()
        {
            await using var s = new School(); await s.StartAsync(); await s.SwitchOnAbsenceNoticesAsync();
            await s.AbsentStudent("Ravi", await s.Guardian());
            var sender = new Sender { Succeeds = _ => false };
            for (var i = 0; i < 5; i++) await Tick(sender);
            Assert.Equal(3, sender.Sent.Count);
            var all = await s.AllTimeAsync();
            Assert.Equal((0, 1), (all.Sent, all.Failed));
        }

        [AlertModelFact]
        public async Task Two_siblings_notices_are_never_merged()
        {
            await using var s = new School(); await s.StartAsync(); await s.SwitchOnAbsenceNoticesAsync();
            var guardian = await s.Guardian();
            await s.AbsentStudent("Ravi", guardian);
            await s.AbsentStudent("Meera", guardian);
            var sender = new Sender { Succeeds = m => !m.Content.BodyParameters.Any(p => p.Contains("Meera")) };
            for (var i = 0; i < 4; i++) await Tick(sender);
            Assert.Equal(4, sender.Sent.Count);        // Ravi once, Meera three times
            var all = await s.AllTimeAsync();
            Assert.Equal((1, 1), (all.Sent, all.Failed));
        }
    }
}
