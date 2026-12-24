using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;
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
    /// <summary>
    /// Parent notices, stage B (absence today) and the shared foundation. Everything runs on fakes (an in-memory repository, a fake dispatcher, a clock moved by hand), so no message can leave the machine
    /// and no database is touched. The few database facts (the unique key and the one-statement claim) run only when SMSS_ALERT_TEST_CONN names a SCRATCH database.
    /// </summary>
    public class ParentAlertsBTests
    {
        private const string SchoolA = "ALERTSCHOOL01", SchoolB = "ALERTSCHOOL02";
        private const int ActiveId = 1;
        private static readonly DateOnly Today = FixedClock.Day1;   // 19 Nov 2026 (India)

        // ------------------------------------------------------------------ fakes
        private sealed class LineLog<T> : ILogger<T>
        {
            public readonly List<(LogLevel Level, string Text)> Entries = new();
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel logLevel) => true;
            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                Entries.Add((logLevel, formatter(state, exception) + (exception == null ? "" : " | " + exception)));
            public string All => string.Join("\n", Entries.Select(e => e.Text));
        }

        private sealed class MemStudent
        {
            public string School = SchoolA, Id = "", First = "Ravi", Last = "Rao";
            public bool Active = true;
            public HashSet<DateOnly> Absent = new();
            public List<(DateOnly From, DateOnly To, string Status)> Leaves = new();
            public AlertGuardianRow? Guardian;
        }

        private static AlertGuardianRow Guard(long id = 7, bool consent = true, string? number = "9876543210", int status = ActiveId, long? merged = null, string first = "Asha", string? last = "Rao") =>
            new(id, first, last, number, consent ? DateTime.UtcNow : null, status, merged);

        private sealed class MemRepo : IParentAlertRepository
        {
            public readonly List<TbSchoolNotificationSettings> Settings = new();
            public readonly List<MemStudent> Students = new();
            public readonly List<TbParentAlertLog> Log = new();
            public readonly List<(string School, DateOnly Date)> CandidateAsks = new();
            public string? FailCandidatesFor;
            private readonly object _gate = new();
            private long _next = 1;

            public Task<List<TbSchoolNotificationSettings>> GetAbsentEnabledSettingsAsync(CancellationToken ct) => Task.FromResult(Settings.Where(s => s.AbsentAlertEnabled).ToList());
            public Task<TbSchoolNotificationSettings?> GetSettingsForUpdateAsync(string schoolId, CancellationToken ct) => Task.FromResult(Settings.FirstOrDefault(s => s.SchoolId == schoolId));
            public Task<int?> GetActiveStatusIdAsync(CancellationToken ct) => Task.FromResult<int?>(ActiveId);
            // stage C's members: this fake is for the absence notice only
            public Task<List<TbSchoolNotificationSettings>> GetFeeDueEnabledSettingsAsync(CancellationToken ct) => Task.FromResult(new List<TbSchoolNotificationSettings>());
            public Task<long?> GetCurrentAcademicYearIdAsync(string schoolId, CancellationToken ct) => Task.FromResult<long?>(1);
            public Task<List<FeeDueCandidate>> GetFeeDueCandidatesAsync(string schoolId, long academicYearId, DateOnly monthStart, DateOnly monthEnd, short maxAttempts, bool retryOnly, int take, CancellationToken ct) => throw new NotSupportedException();
            public Task<string?> GetSchoolNameAsync(string schoolId, CancellationToken ct) => Task.FromResult<string?>("School of " + schoolId);

            public Task<List<AlertCandidate>> GetAbsentCandidatesAsync(string schoolId, DateOnly date, short maxAttempts, int take, CancellationToken ct)
            {
                lock (_gate)
                {
                    CandidateAsks.Add((schoolId, date));
                    if (schoolId == FailCandidatesFor) throw new InvalidOperationException("boom 9876543210 Secret Name");
                    var rows = Students.Where(s => s.School == schoolId && s.Active && s.Absent.Contains(date)
                            && !s.Leaves.Any(l => l.Status == "Approved" && l.From <= date && l.To >= date)
                            && !Log.Any(l => l.StudentId == s.Id && l.AlertType == "ABSENT" && l.PeriodKey == date && (l.Status != "FAILED" || l.Attempts >= maxAttempts)))
                        .OrderBy(s => s.Id, StringComparer.Ordinal).Take(take)
                        .Select(s => new AlertCandidate(s.Id, s.First, null, s.Last, s.Guardian)).ToList();
                    return Task.FromResult(rows);
                }
            }

            // the same rules as the one SQL statement of ParentAlertRepository.ClaimAsync
            public Task<long?> ClaimAsync(string schoolId, string studentId, long? guardianId, string alertType, DateOnly periodKey, string initialStatus, string? skipReason, short maxAttempts, CancellationToken ct)
            {
                lock (_gate)
                {
                    var row = Log.FirstOrDefault(l => l.StudentId == studentId && l.AlertType == alertType && l.PeriodKey == periodKey);
                    if (row == null)
                    {
                        Log.Add(new TbParentAlertLog { AlertId = _next++, SchoolId = schoolId, StudentId = studentId, GuardianId = guardianId, AlertType = alertType, PeriodKey = periodKey, Status = initialStatus, SkipReason = skipReason, Attempts = 1 });
                        return Task.FromResult<long?>(Log[^1].AlertId);
                    }
                    if (row.Status == "FAILED" && row.Attempts < maxAttempts && row.SchoolId == schoolId && initialStatus == "PENDING")
                    {
                        row.Status = "PENDING"; row.Attempts++; row.GuardianId = guardianId; row.SkipReason = null;
                        return Task.FromResult<long?>(row.AlertId);
                    }
                    return Task.FromResult<long?>(null);
                }
            }

            public Task CompleteAsync(long alertId, string status, string? skipReason, long? deliveryId, CancellationToken ct)
            {
                lock (_gate) { var r = Log.Single(l => l.AlertId == alertId); r.Status = status; r.SkipReason = skipReason; r.DeliveryId = deliveryId; }
                return Task.CompletedTask;
            }
            public Task<int> SaveChangesAsync(CancellationToken ct) => Task.FromResult(0);
            public void ClearTracking() { }
        }

        private sealed class FakeDispatcher : IParentMessageDispatcher
        {
            public readonly List<ParentMessage> Sent = new();
            public Func<ParentMessage, IReadOnlyList<DeliveryOutcome>> Answer = m => new[] { new DeliveryOutcome(1, "WHATSAPP", "SENT", null) };
            public bool Throws;
            public Task<IReadOnlyList<DeliveryOutcome>> SendAsync(ParentMessage message, CancellationToken ct)
            {
                lock (Sent) Sent.Add(message);
                if (Throws) throw new InvalidOperationException("dispatcher blew up " + message.WhatsAppNumber);
                return Task.FromResult(Answer(message));
            }
        }

        private static TbSchoolNotificationSettings On(string school, int hour = 11, int minute = 0) =>
            new() { SchoolId = school, AbsentAlertEnabled = true, AbsentAlertSendTime = new TimeOnly(hour, minute) };

        private sealed class Rig
        {
            public readonly MemRepo Repo = new();
            public readonly FakeDispatcher Dispatcher = new();
            public readonly LineLog<ParentAlertService> Log = new();
            public FixedClock Clock = new(0, 11, 5);                       // 19 Nov 2026, 11:05 India time
            public ParentNoticesOptions Options = new() { Enabled = true };
            public Func<string?, string, bool> Open = (_, _) => true;
            public readonly List<(string? School, string Feature)> Asked = new();

            public MemStudent Absent(string school, string id) => Add(school, id, Today);
            public MemStudent Add(string school, string id, DateOnly day)
            {
                var s = new MemStudent { School = school, Id = id, Guardian = Guard() };
                s.Absent.Add(day); Repo.Students.Add(s); return s;
            }
            public ParentAlertService Service()
            {
                var features = Fake.Of<IFeatureAccessService>(new() { ["IsOpenAsync"] = (Func<object?[], object?>)(a => { Asked.Add(((string?)a[0], (string)a[1]!)); return Open((string?)a[0], (string)a[1]!); }) });
                return new ParentAlertService(Repo, Dispatcher, Microsoft.Extensions.Options.Options.Create(Options), Clock, Log, features);
            }
        }

        // ------------------------------------------------------------------ off by default, twice
        [Fact]
        public async Task The_global_switch_is_off_by_default_and_then_the_job_touches_nothing()
        {
            Assert.False(new ParentNoticesOptions().Enabled);
            var r = new Rig { Options = new ParentNoticesOptions() };
            r.Repo.Settings.Add(On(SchoolA)); r.Absent(SchoolA, "S1");
            var result = await r.Service().RunTickAsync(default);
            Assert.True(result.Disabled);
            Assert.Empty(r.Dispatcher.Sent); Assert.Empty(r.Repo.CandidateAsks); Assert.Empty(r.Repo.Log);
        }

        [Fact]
        public async Task A_school_that_did_not_switch_it_on_sends_nothing_even_with_the_global_switch_on()
        {
            var r = new Rig();
            r.Repo.Settings.Add(new TbSchoolNotificationSettings { SchoolId = SchoolA });   // the defaults: off
            Assert.False(new TbSchoolNotificationSettings().AbsentAlertEnabled);
            Assert.Equal(new TimeOnly(11, 0), new TbSchoolNotificationSettings().AbsentAlertSendTime);
            r.Absent(SchoolA, "S1");
            await r.Service().RunTickAsync(default);
            Assert.Empty(r.Dispatcher.Sent); Assert.Empty(r.Repo.CandidateAsks);
        }

        [Fact]
        public async Task Nothing_goes_before_the_schools_send_time_and_the_message_goes_after_it()
        {
            var r = new Rig { Clock = new FixedClock(0, 10, 59) };
            r.Repo.Settings.Add(On(SchoolA)); r.Absent(SchoolA, "S1");
            await r.Service().RunTickAsync(default);
            Assert.Empty(r.Dispatcher.Sent);
            r.Clock.At(0, 11, 0);
            await r.Service().RunTickAsync(default);
            Assert.Single(r.Dispatcher.Sent);
        }

        // ------------------------------------------------------------------ what is sent, and to whom
        [Fact]
        public async Task The_message_is_the_absent_template_for_the_primary_guardian_with_the_school_taken_from_the_data()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Absent(SchoolA, "S1");
            await r.Service().RunTickAsync(default);
            var m = Assert.Single(r.Dispatcher.Sent);
            Assert.Equal(SchoolA, m.SchoolId);
            Assert.Equal(7, m.GuardianId);
            Assert.Equal(ParentTemplateCodes.StudentAbsent, m.TemplateCode);
            Assert.Equal(MessagePurposes.AbsentAlert, m.Purpose);
            Assert.Equal("+919876543210", m.WhatsAppNumber);                       // stored form
            Assert.Null(m.EmailAddress); Assert.Null(m.Email);                     // WhatsApp only
            Assert.Equal(new[] { "Asha Rao", "Ravi Rao", "School of " + SchoolA, "19 Nov 2026" }, m.WhatsApp!.BodyParameters);
            Assert.Null(m.WhatsApp.ButtonParameter);
            var row = Assert.Single(r.Repo.Log);
            Assert.Equal(("SENT", "ABSENT", Today), (row.Status, row.AlertType, row.PeriodKey));
            Assert.Equal(Today, r.Repo.Settings[0].LastAbsentAlertRunDate);
        }

        [Fact]
        public async Task A_second_tick_or_two_ticks_at_once_never_send_a_student_twice_for_the_same_date()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            for (var i = 0; i < 5; i++) r.Absent(SchoolA, "S" + i);
            var a = r.Service(); var b = r.Service();
            await Task.WhenAll(a.RunTickAsync(default), b.RunTickAsync(default));
            await a.RunTickAsync(default);
            Assert.Equal(5, r.Dispatcher.Sent.Count);
            Assert.Equal(5, r.Repo.Log.Count);
            Assert.All(r.Repo.Log, l => Assert.Equal("SENT", l.Status));
        }

        [Fact]
        public async Task Only_todays_india_date_is_ever_asked_for_and_yesterdays_absence_is_never_sent()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA, 0, 30));
            r.Add(SchoolA, "OLD", Today.AddDays(-1));                              // absent yesterday only
            r.Clock = new FixedClock(0, 1, 0);                                     // 19 Nov 01:00 India time = 18 Nov 19:30 UTC: the server's UTC date is still the 18th
            await r.Service().RunTickAsync(default);
            Assert.NotEmpty(r.Repo.CandidateAsks);
            Assert.All(r.Repo.CandidateAsks, a => Assert.Equal(Today, a.Date));
            Assert.Empty(r.Dispatcher.Sent);
            r.Add(SchoolA, "NEW", Today);
            await r.Service().RunTickAsync(default);
            Assert.Equal("NEW", r.Repo.Log.Single().StudentId);
            Assert.Equal("19 Nov 2026", r.Dispatcher.Sent.Single().WhatsApp!.BodyParameters[3]);
        }

        [Fact]
        public async Task A_student_on_approved_leave_is_skipped_but_pending_rejected_or_other_dates_are_not()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Absent(SchoolA, "APPROVED").Leaves.Add((Today.AddDays(-1), Today.AddDays(1), "Approved"));
            r.Absent(SchoolA, "PENDING").Leaves.Add((Today, Today, "Pending"));
            r.Absent(SchoolA, "REJECTED").Leaves.Add((Today, Today, "Rejected"));
            r.Absent(SchoolA, "CANCELLED").Leaves.Add((Today, Today, "Cancelled"));
            r.Absent(SchoolA, "OTHERDAY").Leaves.Add((Today.AddDays(1), Today.AddDays(2), "Approved"));
            await r.Service().RunTickAsync(default);
            Assert.Equal(new[] { "CANCELLED", "OTHERDAY", "PENDING", "REJECTED" }, r.Repo.Log.Select(l => l.StudentId).OrderBy(x => x));
            Assert.DoesNotContain(r.Repo.Log, l => l.StudentId == "APPROVED");
            Assert.Equal(4, r.Dispatcher.Sent.Count);
        }

        [Fact]
        public async Task A_present_student_and_an_inactive_student_are_not_messaged()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Repo.Students.Add(new MemStudent { Id = "PRESENT", Guardian = Guard() });            // no absent mark today
            r.Absent(SchoolA, "GONE").Active = false;
            await r.Service().RunTickAsync(default);
            Assert.Empty(r.Dispatcher.Sent); Assert.Empty(r.Repo.Log);
        }

        [Fact]
        public async Task Another_schools_students_are_never_read_or_messaged()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Repo.Settings.Add(new TbSchoolNotificationSettings { SchoolId = SchoolB });          // B did not switch it on
            r.Absent(SchoolA, "A1"); r.Absent(SchoolB, "B1");
            await r.Service().RunTickAsync(default);
            Assert.All(r.Dispatcher.Sent, m => Assert.Equal(SchoolA, m.SchoolId));
            Assert.Equal(new[] { "A1" }, r.Repo.Log.Select(l => l.StudentId));
            Assert.All(r.Repo.CandidateAsks, a => Assert.Equal(SchoolA, a.School));
        }

        [Fact]
        public async Task A_school_with_the_attendance_feature_locked_sends_nothing_and_the_check_names_that_school()
        {
            var r = new Rig { Open = (_, _) => false };
            r.Repo.Settings.Add(On(SchoolA)); r.Absent(SchoolA, "S1");
            await r.Service().RunTickAsync(default);
            Assert.Empty(r.Dispatcher.Sent);
            Assert.Equal((SchoolA, FeatureCodes.Attendance), Assert.Single(r.Asked));
        }

        // ------------------------------------------------------------------ who may be messaged
        [Theory]
        [InlineData("noconsent", AlertSkipReasons.NoConsent)]
        [InlineData("nonumber", AlertSkipReasons.NoNumber)]
        [InlineData("badnumber", AlertSkipReasons.NoNumber)]
        [InlineData("inactive", AlertSkipReasons.Inactive)]
        [InlineData("merged", AlertSkipReasons.Inactive)]
        [InlineData("noguardian", AlertSkipReasons.NoGuardian)]
        public async Task A_guardian_who_may_not_be_messaged_is_skipped_with_a_reason_once_and_nothing_is_sent(string kind, string reason)
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Absent(SchoolA, "S1").Guardian = kind switch
            {
                "noconsent" => Guard(consent: false),
                "nonumber" => Guard(number: null),
                "badnumber" => Guard(number: "12345"),
                "inactive" => Guard(status: 2),
                "merged" => Guard(merged: 9),
                _ => null,
            };
            await r.Service().RunTickAsync(default);
            await r.Service().RunTickAsync(default);                                // the next tick does not look at the student again
            Assert.Empty(r.Dispatcher.Sent);
            var row = Assert.Single(r.Repo.Log);
            Assert.Equal(("SKIPPED", reason), (row.Status, row.SkipReason));
        }

        [Fact]
        public void The_recipient_rule_is_one_shared_function()
        {
            Assert.Null(ParentAlertRecipients.Evaluate(Guard(number: "+91 98765 43210"), ActiveId, out var n)); Assert.Equal("+919876543210", n);
            Assert.Equal(AlertSkipReasons.NoNumber, ParentAlertRecipients.Evaluate(Guard(number: "   "), ActiveId, out var none)); Assert.Null(none);
        }

        // ------------------------------------------------------------------ failures never spread
        [Fact]
        public async Task A_failed_delivery_is_retried_at_later_ticks_up_to_the_cap_and_then_left_alone()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Absent(SchoolA, "S1");
            r.Dispatcher.Answer = _ => new[] { new DeliveryOutcome(5, "WHATSAPP", "FAILED", "META_131026") };
            for (var i = 0; i < 6; i++) await r.Service().RunTickAsync(default);
            Assert.Equal(3, r.Dispatcher.Sent.Count);                               // ParentNotices:MaxAttempts
            var row = Assert.Single(r.Repo.Log);
            Assert.Equal(("FAILED", (short)3), (row.Status, row.Attempts));
        }

        [Fact]
        public async Task A_dispatcher_that_throws_is_a_failed_row_and_the_tick_still_finishes_the_other_students()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Absent(SchoolA, "S1"); r.Absent(SchoolA, "S2");
            r.Dispatcher.Throws = true;
            var result = await r.Service().RunTickAsync(default);
            Assert.Equal(2, result.Failed);
            Assert.All(r.Repo.Log, l => Assert.Equal("FAILED", l.Status));
        }

        [Fact]
        public async Task A_channel_switched_off_is_skipped_and_not_retried()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Absent(SchoolA, "S1");
            r.Dispatcher.Answer = _ => new[] { new DeliveryOutcome(6, "WHATSAPP", "SKIPPED", "CHANNEL_OFF") };
            await r.Service().RunTickAsync(default); await r.Service().RunTickAsync(default);
            Assert.Single(r.Dispatcher.Sent);
            var row = Assert.Single(r.Repo.Log);
            Assert.Equal(("SKIPPED", "CHANNEL_OFF"), (row.Status, row.SkipReason));
        }

        [Fact]
        public async Task A_school_whose_run_fails_does_not_stop_the_next_school()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Repo.Settings.Add(On(SchoolB));
            r.Absent(SchoolA, "A1"); r.Absent(SchoolB, "B1");
            r.Repo.FailCandidatesFor = SchoolA;
            var result = await r.Service().RunTickAsync(default);
            Assert.Equal(1, result.SchoolsFailed);
            Assert.Equal(SchoolB, Assert.Single(r.Dispatcher.Sent).SchoolId);
        }

        [Fact]
        public async Task Attendance_marked_after_the_first_run_is_picked_up_at_the_next_tick_and_only_the_new_student_is_sent()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Absent(SchoolA, "EARLY");
            await r.Service().RunTickAsync(default);
            r.Absent(SchoolA, "LATE");
            await r.Service().RunTickAsync(default);
            Assert.Equal(new[] { "EARLY", "LATE" }, r.Repo.Log.Select(l => l.StudentId).OrderBy(x => x));
            Assert.Equal(2, r.Dispatcher.Sent.Count);
        }

        [Fact]
        public async Task The_log_has_counts_and_school_ids_only_never_a_number_or_a_name()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Repo.Settings.Add(On(SchoolB));
            r.Absent(SchoolA, "S1").First = "Secretname";
            r.Absent(SchoolA, "S2").Guardian = Guard(consent: false);
            r.Absent(SchoolB, "S3");
            r.Repo.FailCandidatesFor = SchoolB;                                    // its exception text quotes a number and a name
            await r.Service().RunTickAsync(default);
            var all = r.Log.All;
            Assert.NotEmpty(all);
            foreach (var secret in new[] { "9876543210", "919876543210", "Secretname", "Asha", "Ravi", "marked absent", "Secret Name" }) Assert.DoesNotContain(secret, all);
            Assert.Contains("sent=1", all);
        }

        [Fact]
        public async Task The_hosted_service_swallows_a_failing_tick()
        {
            var boom = new ServiceCollection().AddScoped<IParentAlertService>(_ => new Throwing()).BuildServiceProvider();
            var svc = new ParentAlertsHostedService(boom.GetRequiredService<IServiceScopeFactory>(), new LineLog<ParentAlertsHostedService>(), Microsoft.Extensions.Options.Options.Create(new ParentNoticesOptions()));
            await svc.TickAsync(default);                                           // must not throw
        }
        private sealed class Throwing : IParentAlertService { public Task<ParentAlertTickResult> RunTickAsync(CancellationToken ct) => throw new InvalidOperationException("db not migrated"); }

        // ------------------------------------------------------------------ the three templates (shared foundation)
        [Fact]
        public void The_three_new_builders_fill_exactly_the_documented_variables_in_order()
        {
            var ready = ParentTemplates.StudentReady("Ravi Rao", "Green Valley School", "GVS001ST014");
            Assert.Equal(new[] { "Ravi Rao", "Green Valley School", "GVS001ST014" }, ready.BodyParameters);
            var absent = ParentTemplates.StudentAbsent("Asha Rao", "Ravi Rao", "Green Valley School", new DateOnly(2026, 12, 3));
            Assert.Equal(new[] { "Asha Rao", "Ravi Rao", "Green Valley School", "03 Dec 2026" }, absent.BodyParameters);
            var due = ParentTemplates.FeeDue("Asha Rao", "Ravi Rao", "Green Valley School", new DateOnly(2026, 12, 1), 12500m, new DateOnly(2026, 12, 28));
            Assert.Equal(new[] { "Asha Rao", "Ravi Rao", "Green Valley School", "December 2026", "12500", "28 Dec 2026" }, due.BodyParameters);
            foreach (var c in new[] { ready, absent, due }) { Assert.Equal(ParentTemplates.BodyVariableCount(c.TemplateCode), c.BodyParameters.Count); Assert.Null(c.ButtonParameter); }
        }

        [Theory]
        [InlineData(12500, "12500")] [InlineData(12500.5, "12500.50")] [InlineData(0.05, "0.05")] [InlineData(1234567.891, "1234567.89")] [InlineData(100.00, "100")]
        public void The_amount_has_no_symbol_no_thousands_separator_and_paise_only_when_there_are_some(double amount, string expected) =>
            Assert.Equal(expected, ParentTemplates.Rupees((decimal)amount));

        [Fact]
        public void A_variable_never_carries_a_line_break_or_a_run_of_spaces_which_Meta_refuses()
        {
            var c = ParentTemplates.StudentAbsent("Asha\r\n  Rao", "Ravi\tRao ", "  Green   Valley", new DateOnly(2026, 12, 3));
            Assert.Equal(new[] { "Asha Rao", "Ravi Rao", "Green Valley" }, c.BodyParameters.Take(3));
        }

        [Fact]
        public void The_meta_names_default_to_the_codes_and_can_be_overridden_by_settings()
        {
            var o = new WhatsAppOptions();
            Assert.Equal(("student_ready", "parent_student_absent", "parent_fee_due"), (o.MetaNameOf(ParentTemplateCodes.StudentReady), o.MetaNameOf(ParentTemplateCodes.StudentAbsent), o.MetaNameOf(ParentTemplateCodes.FeeDue)));
            o.TemplateParentStudentAbsent = "absent_v2";
            Assert.Equal("absent_v2", o.MetaNameOf(ParentTemplateCodes.StudentAbsent));
        }

        [Fact]
        public void The_committed_settings_keep_every_parent_notice_off()
        {
            var json = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Find("smss-api", "appsettings.json")));
            Assert.False(json.RootElement.GetProperty("ParentNotices").GetProperty("Enabled").GetBoolean());
            Assert.False(json.RootElement.GetProperty("WhatsApp").GetProperty("Enabled").GetBoolean());
        }

        private static string Find(params string[] parts)
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir != null && !File.Exists(Path.Combine(new[] { dir.FullName }.Concat(parts).ToArray()))) dir = dir.Parent;
            Assert.NotNull(dir);
            return Path.Combine(new[] { dir!.FullName }.Concat(parts).ToArray());
        }

        // ------------------------------------------------------------------ the school's own switch (settings service)
        private static NotificationSettingsService SettingsService(TbSchoolNotificationSettings existing)
        {
            var repo = Fake.Of<INotificationRepository>(new()
            {
                ["GetSettingsForUpdateAsync"] = (Func<object?[], object?>)(_ => existing),
                ["SaveChangesAsync"] = (Func<object?[], object?>)(_ => 1),
            });
            return new NotificationSettingsService(repo, new LineLog<NotificationSettingsService>());
        }

        [Fact]
        public async Task Saving_without_the_absence_fields_leaves_them_unchanged_so_an_older_client_cannot_switch_it_on()
        {
            var existing = new TbSchoolNotificationSettings { SchoolId = SchoolA, AbsentAlertEnabled = true, AbsentAlertSendTime = new TimeOnly(10, 15) };
            var reply = await SettingsService(existing).SaveAsync(SchoolA, 1, new NotificationSettingsRequest { FeeReminderEnabled = true, FeeReminderSendTime = "09:00" }, default);
            Assert.Equal(200, reply.StatusCode);
            Assert.True(existing.AbsentAlertEnabled); Assert.Equal(new TimeOnly(10, 15), existing.AbsentAlertSendTime);
            Assert.Equal("10:15", reply.Data!.AbsentAlertSendTime);
            var off = new TbSchoolNotificationSettings { SchoolId = SchoolA };
            await SettingsService(off).SaveAsync(SchoolA, 1, new NotificationSettingsRequest { FeeReminderEnabled = true, FeeReminderSendTime = "09:00" }, default);
            Assert.False(off.AbsentAlertEnabled);                                   // an older client never turns it on
        }

        [Fact]
        public async Task A_school_can_switch_absence_messages_on_with_a_time()
        {
            var existing = new TbSchoolNotificationSettings { SchoolId = SchoolA };
            var on = await SettingsService(existing).SaveAsync(SchoolA, 1, new NotificationSettingsRequest { FeeReminderSendTime = "09:00", AbsentAlertEnabled = true, AbsentAlertSendTime = "12:30" }, default);
            Assert.True(on.Data!.AbsentAlertEnabled); Assert.Equal("12:30", on.Data.AbsentAlertSendTime);
            Assert.True(existing.AbsentAlertEnabled); Assert.Equal(new TimeOnly(12, 30), existing.AbsentAlertSendTime);
        }

        [Theory] [InlineData("25:00")] [InlineData("9:5")] [InlineData("")] [InlineData("noon")]
        public async Task A_bad_absence_time_is_refused_and_nothing_is_changed(string bad)
        {
            var existing = new TbSchoolNotificationSettings { SchoolId = SchoolA };
            var reply = await SettingsService(existing).SaveAsync(SchoolA, 1, new NotificationSettingsRequest { FeeReminderSendTime = "09:00", AbsentAlertEnabled = true, AbsentAlertSendTime = bad }, default);
            Assert.Equal(400, reply.StatusCode);
            Assert.False(existing.AbsentAlertEnabled);
        }

        // ------------------------------------------------------------------ the database's own guarantees (scratch database only)
        public sealed class AlertDbFactAttribute : FactAttribute
        {
            public const string Variable = "SMSS_ALERT_TEST_CONN";
            public AlertDbFactAttribute() { if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(Variable))) Skip = $"Set {Variable} to a SCRATCH database (script 41 applied) to run the claim tests."; }
        }

        private static dbContext Ctx() => new(new DbContextOptionsBuilder<dbContext>().UseNpgsql(Environment.GetEnvironmentVariable(AlertDbFactAttribute.Variable)).Options);

        private static async Task Seed(string student)
        {
            await using var c = new NpgsqlConnection(Environment.GetEnvironmentVariable(AlertDbFactAttribute.Variable));
            await c.OpenAsync();
            await using var cmd = new NpgsqlCommand("insert into tb_schools values ('S1') on conflict do nothing; insert into tb_students values (@s) on conflict do nothing", c);
            cmd.Parameters.AddWithValue("s", student);
            await cmd.ExecuteNonQueryAsync();
        }

        [AlertDbFact]
        public async Task The_database_lets_exactly_one_of_many_simultaneous_claims_win_and_refuses_a_second_row()
        {
            var student = "C" + Guid.NewGuid().ToString("N")[..10];
            await Seed(student);
            var date = new DateOnly(2026, 11, 19);
            var tasks = Enumerable.Range(0, 20).Select(async _ => { await using var db = Ctx(); return await new ParentAlertRepository(db).ClaimAsync("S1", student, null, "ABSENT", date, "PENDING", null, 3, default); }).ToArray();
            var winners = (await Task.WhenAll(tasks)).Where(x => x != null).ToList();
            Assert.Single(winners);
            await using var db2 = Ctx();
            Assert.Equal(1, await db2.ParentAlertLog.CountAsync(l => l.StudentId == student));
            // a plain second insert is refused by the unique key itself
            await Assert.ThrowsAnyAsync<DbUpdateException>(async () =>
            {
                db2.ParentAlertLog.Add(new TbParentAlertLog { SchoolId = "S1", StudentId = student, AlertType = "ABSENT", PeriodKey = date, Status = "SENT", Attempts = 1, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });
                await db2.SaveChangesAsync();
            });
        }

        [AlertDbFact]
        public async Task A_failed_row_is_taken_again_only_under_the_cap_and_sent_skipped_or_pending_rows_never_are()
        {
            var student = "D" + Guid.NewGuid().ToString("N")[..10];
            await Seed(student);
            var date = new DateOnly(2026, 11, 20);
            await using var db = Ctx(); var repo = new ParentAlertRepository(db);
            var id = await repo.ClaimAsync("S1", student, null, "ABSENT", date, "PENDING", null, 3, default);
            Assert.NotNull(id);
            Assert.Null(await repo.ClaimAsync("S1", student, null, "ABSENT", date, "PENDING", null, 3, default));        // PENDING: someone is sending it
            await repo.CompleteAsync(id!.Value, "FAILED", null, null, default);
            Assert.Equal(id, await repo.ClaimAsync("S1", student, null, "ABSENT", date, "PENDING", null, 3, default));    // attempt 2
            await repo.CompleteAsync(id.Value, "FAILED", null, null, default);
            Assert.Equal(id, await repo.ClaimAsync("S1", student, null, "ABSENT", date, "PENDING", null, 3, default));    // attempt 3
            await repo.CompleteAsync(id.Value, "FAILED", null, null, default);
            Assert.Null(await repo.ClaimAsync("S1", student, null, "ABSENT", date, "PENDING", null, 3, default));         // the cap
            await repo.CompleteAsync(id.Value, "SENT", null, null, default);
            Assert.Null(await repo.ClaimAsync("S1", student, null, "ABSENT", date, "PENDING", null, 3, default));         // SENT is final
            // a SKIPPED record is never re-taken either
            var other = "E" + Guid.NewGuid().ToString("N")[..10]; await Seed(other);
            Assert.NotNull(await repo.ClaimAsync("S1", other, null, "ABSENT", date, "SKIPPED", "NO_CONSENT", 3, default));
            Assert.Null(await repo.ClaimAsync("S1", other, null, "ABSENT", date, "PENDING", null, 3, default));
            // a new date is a new notice
            Assert.NotNull(await repo.ClaimAsync("S1", student, null, "ABSENT", date.AddDays(1), "PENDING", null, 3, default));
        }
    }
}
