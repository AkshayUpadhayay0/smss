using Microsoft.Extensions.Logging;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using smss_api_service_layer.service;
using Xunit;

namespace smss_api_tests
{
    /// <summary>
    /// Parent notices, stage C (fee due this month). Fakes only: an in-memory repository that applies the same rules as the SQL, a fake dispatcher, a clock moved by hand. Nothing is sent and no database is touched.
    /// The rules as decided: only a student with an unpaid installment DUE IN THE SEND MONTH is messaged; the amount is everything still owed on installments due on or before the end of that month (arrears included,
    /// late fee left out); the last date is the latest due date among this month's unpaid installments.
    /// </summary>
    public class ParentAlertsCTests
    {
        private const string SchoolA = "FEESCHOOL0001", SchoolB = "FEESCHOOL0002";
        private const int ActiveId = 1;
        private static readonly DateOnly Dec1 = new(2026, 12, 1);

        // FixedClock(day, hour, minute): day 0 = 19 Nov 2026 (India); At() works out the day number from a date.
        private static FixedClock At(DateOnly date, int hour, int minute) => new(date.DayNumber - new DateOnly(2026, 11, 19).DayNumber, hour, minute);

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
            public bool Active = true, Enrolled = true;
            public List<(DateOnly Due, decimal Amount, decimal Paid)> Dues = new();
            public AlertGuardianRow? Guardian = Guard();
        }

        private static AlertGuardianRow Guard(long id = 7, bool consent = true, string? number = "9876543210", int status = ActiveId, long? merged = null) =>
            new(id, "Asha", "Rao", number, consent ? DateTime.UtcNow : null, status, merged);

        private sealed class MemRepo : IParentAlertRepository
        {
            public readonly List<TbSchoolNotificationSettings> Settings = new();
            public readonly List<MemStudent> Students = new();
            public readonly List<TbParentAlertLog> Log = new();
            public readonly List<(string School, DateOnly Start, DateOnly End, bool RetryOnly)> Asks = new();
            public string? FailCandidatesFor;
            public bool FailFeeSettingsRead;
            private readonly object _gate = new();
            private long _next = 1;

            public Task<List<TbSchoolNotificationSettings>> GetAbsentEnabledSettingsAsync(CancellationToken ct) => Task.FromResult(new List<TbSchoolNotificationSettings>());
            public Task<List<TbSchoolNotificationSettings>> GetFeeDueEnabledSettingsAsync(CancellationToken ct) =>
                FailFeeSettingsRead ? throw new InvalidOperationException("column does not exist") : Task.FromResult(Settings.Where(s => s.FeeDueAlertEnabled).ToList());
            public Task<TbSchoolNotificationSettings?> GetSettingsForUpdateAsync(string schoolId, CancellationToken ct) => Task.FromResult(Settings.FirstOrDefault(s => s.SchoolId == schoolId));
            public Task<long?> GetCurrentAcademicYearIdAsync(string schoolId, CancellationToken ct) => Task.FromResult<long?>(5);
            public Task<int?> GetActiveStatusIdAsync(CancellationToken ct) => Task.FromResult<int?>(ActiveId);
            public Task<string?> GetSchoolNameAsync(string schoolId, CancellationToken ct) => Task.FromResult<string?>("School of " + schoolId);
            public Task<List<AlertCandidate>> GetAbsentCandidatesAsync(string schoolId, DateOnly date, short maxAttempts, int take, CancellationToken ct) => throw new NotSupportedException();

            // the same rules as ParentAlertRepository.GetFeeDueCandidatesAsync
            public Task<List<FeeDueCandidate>> GetFeeDueCandidatesAsync(string schoolId, long academicYearId, DateOnly monthStart, DateOnly monthEnd, short maxAttempts, bool retryOnly, int take, CancellationToken ct)
            {
                lock (_gate)
                {
                    Asks.Add((schoolId, monthStart, monthEnd, retryOnly));
                    if (schoolId == FailCandidatesFor) throw new InvalidOperationException("boom 9876543210 Secret Name 4500");
                    var rows = new List<FeeDueCandidate>();
                    foreach (var s in Students.Where(x => x.School == schoolId && x.Active && x.Enrolled).OrderBy(x => x.Id, StringComparer.Ordinal))
                    {
                        var unpaid = s.Dues.Where(d => d.Paid < d.Amount && d.Due <= monthEnd).ToList();
                        var thisMonth = unpaid.Where(d => d.Due >= monthStart).ToList();
                        if (thisMonth.Count == 0) continue;
                        var hasLog = Log.Any(l => l.StudentId == s.Id && l.AlertType == "FEE_DUE" && l.PeriodKey == monthStart && (l.Status != "FAILED" || l.Attempts >= maxAttempts));
                        if (hasLog) continue;
                        if (retryOnly && !Log.Any(l => l.StudentId == s.Id && l.AlertType == "FEE_DUE" && l.PeriodKey == monthStart && l.Status == "FAILED")) continue;
                        rows.Add(new FeeDueCandidate(s.Id, s.First, null, s.Last, s.Guardian, unpaid.Sum(d => d.Amount - d.Paid), thisMonth.Max(d => d.Due)));
                        if (rows.Count == take) break;
                    }
                    return Task.FromResult(rows);
                }
            }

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

        private sealed class FakeEarlier : IEarlierYearDuesRepository
        {
            public readonly Dictionary<string, decimal> Owed = new();
            public readonly List<string> Asked = new();
            public Task<List<EarlierYearAmountRow>> GetOutstandingAsync(string schoolId, IReadOnlyList<string> studentIds, IReadOnlyList<DateOnly> referenceStarts, DateOnly overdueBefore, CancellationToken ct)
            {
                Asked.AddRange(studentIds);
                return Task.FromResult(studentIds.Where(Owed.ContainsKey).Select(id => new EarlierYearAmountRow { StudentId = id, AcademicYearId = 4, YearName = "2025-26", YearStart = new DateOnly(2025, 4, 1), Outstanding = Owed[id] }).ToList());
            }
            public Task<DateOnly?> GetYearStartAsync(string schoolId, long academicYearId, CancellationToken ct) => Task.FromResult<DateOnly?>(new DateOnly(2026, 4, 1));
            public Task<List<EarlierDueRow>> GetDuesAsync(string schoolId, string studentId, DateOnly referenceStart, CancellationToken ct) => throw new NotSupportedException();
        }

        private static TbSchoolNotificationSettings On(string school, int day = 5, int hour = 10, int minute = 0) =>
            new() { SchoolId = school, FeeDueAlertEnabled = true, FeeDueAlertDay = (short)day, FeeDueAlertSendTime = new TimeOnly(hour, minute) };

        private sealed class Rig
        {
            public readonly MemRepo Repo = new();
            public readonly FakeDispatcher Dispatcher = new();
            public readonly FakeEarlier Earlier = new();
            public readonly LineLog<ParentAlertService> Log = new();
            public FixedClock Clock = At(new DateOnly(2026, 12, 5), 10, 5);       // 5 Dec 2026, 10:05 India time
            public ParentNoticesOptions Options = new() { Enabled = true };
            public bool UseEarlier;
            public Func<string?, string, bool> Open = (_, _) => true;
            public readonly List<(string? School, string Feature)> Asked = new();

            public MemStudent Owes(string school, string id, params (string Due, decimal Amount, decimal Paid)[] dues)
            {
                var s = new MemStudent { School = school, Id = id };
                s.Dues.AddRange(dues.Select(d => (DateOnly.Parse(d.Due, System.Globalization.CultureInfo.InvariantCulture), d.Amount, d.Paid)));
                Repo.Students.Add(s); return s;
            }
            public ParentAlertService Service()
            {
                var features = Fake.Of<IFeatureAccessService>(new() { ["IsOpenAsync"] = (Func<object?[], object?>)(a => { Asked.Add(((string?)a[0], (string)a[1]!)); return Open((string?)a[0], (string)a[1]!); }) });
                return new ParentAlertService(Repo, Dispatcher, Microsoft.Extensions.Options.Options.Create(Options), Clock, Log, features, UseEarlier ? Earlier : null);
            }
        }

        // ------------------------------------------------------------------ off by default, twice
        [Fact]
        public async Task Fee_due_notices_are_off_by_default_globally_and_per_school()
        {
            var defaults = new TbSchoolNotificationSettings();
            Assert.False(defaults.FeeDueAlertEnabled);
            Assert.Equal((short)1, defaults.FeeDueAlertDay);
            Assert.Equal(new TimeOnly(10, 0), defaults.FeeDueAlertSendTime);

            var r = new Rig { Options = new ParentNoticesOptions() };               // the global switch off
            r.Repo.Settings.Add(On(SchoolA)); r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0));
            Assert.True((await r.Service().RunTickAsync(default)).Disabled);
            Assert.Empty(r.Dispatcher.Sent); Assert.Empty(r.Repo.Asks);

            var r2 = new Rig();                                                      // the school's switch off
            r2.Repo.Settings.Add(new TbSchoolNotificationSettings { SchoolId = SchoolA }); r2.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0));
            await r2.Service().RunTickAsync(default);
            Assert.Empty(r2.Dispatcher.Sent); Assert.Empty(r2.Repo.Asks);
        }

        // ------------------------------------------------------------------ the send day
        [Fact]
        public async Task Nothing_goes_before_the_send_day_or_before_the_send_time_on_it_and_a_missed_day_is_made_up_later_in_the_month()
        {
            var r = new Rig { Clock = At(new DateOnly(2026, 12, 4), 23, 59) };
            r.Repo.Settings.Add(On(SchoolA, 5, 10, 0)); r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0));
            await r.Service().RunTickAsync(default);
            Assert.Empty(r.Dispatcher.Sent);                                          // the day before
            r.Clock = At(new DateOnly(2026, 12, 5), 9, 59);
            await r.Service().RunTickAsync(default);
            Assert.Empty(r.Dispatcher.Sent);                                          // the day, before the time
            r.Clock = At(new DateOnly(2026, 12, 5), 10, 0);
            await r.Service().RunTickAsync(default);
            Assert.Single(r.Dispatcher.Sent);                                         // the day, at the time

            var late = new Rig { Clock = At(new DateOnly(2026, 12, 9), 0, 10) };      // the API was down on the 5th: any time of a later day
            late.Repo.Settings.Add(On(SchoolA, 5, 10, 0)); late.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0));
            await late.Service().RunTickAsync(default);
            Assert.Single(late.Dispatcher.Sent);
        }

        [Fact]
        public async Task A_new_month_is_a_new_notice_and_the_period_is_the_first_of_the_india_month()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0), ("2027-01-10", 1000, 0));
            await r.Service().RunTickAsync(default);
            r.Clock = At(new DateOnly(2027, 1, 5), 10, 5);
            await r.Service().RunTickAsync(default);
            Assert.Equal(new[] { new DateOnly(2026, 12, 1), new DateOnly(2027, 1, 1) }, r.Repo.Log.Select(l => l.PeriodKey).OrderBy(x => x));
            Assert.Equal(2, r.Dispatcher.Sent.Count);
            Assert.Equal("January 2027", r.Dispatcher.Sent[1].WhatsApp!.BodyParameters[3]);
            Assert.Equal(new DateOnly(2027, 1, 31), r.Repo.Asks.Last().End);
        }

        // ------------------------------------------------------------------ who is messaged, and what the message says
        [Fact]
        public async Task Only_a_student_with_an_unpaid_installment_due_in_the_send_month_is_messaged()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Owes(SchoolA, "DECUNPAID", ("2026-12-10", 1000, 0));
            r.Owes(SchoolA, "DECPARTLY", ("2026-12-10", 1000, 400));
            r.Owes(SchoolA, "DECPAID", ("2026-12-10", 1000, 1000));                   // nothing owed
            r.Owes(SchoolA, "OLDERONLY", ("2026-11-10", 1000, 0), ("2026-10-10", 500, 0));   // only older dues: the push reminder covers them
            r.Owes(SchoolA, "NEXTMONTH", ("2027-01-10", 1000, 0));                    // not due yet
            r.Owes(SchoolA, "OLDERPLUSPAIDNOW", ("2026-11-10", 1000, 0), ("2026-12-10", 500, 500));   // this month is paid, only arrears left: not messaged
            r.Owes(SchoolA, "NODUES");
            await r.Service().RunTickAsync(default);
            Assert.Equal(new[] { "DECPARTLY", "DECUNPAID" }, r.Repo.Log.Select(l => l.StudentId).OrderBy(x => x));
            Assert.Equal(2, r.Dispatcher.Sent.Count);
        }

        [Fact]
        public async Task The_message_is_the_fee_due_template_with_arrears_in_the_amount_and_the_latest_date_of_the_month()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Owes(SchoolA, "S1",
                ("2026-10-10", 700, 100),      // arrears: 600 still owed
                ("2026-11-10", 400, 0),        // arrears: 400
                ("2026-12-05", 300, 0),        // this month: 300
                ("2026-12-28", 700, 200),      // this month: 500 (latest date of the month)
                ("2026-12-15", 900, 900),      // paid: ignored
                ("2027-01-10", 5000, 0));      // next month: not in the total
            await r.Service().RunTickAsync(default);
            var m = Assert.Single(r.Dispatcher.Sent);
            Assert.Equal(SchoolA, m.SchoolId);
            Assert.Equal(7, m.GuardianId);
            Assert.Equal(ParentTemplateCodes.FeeDue, m.TemplateCode);
            Assert.Equal(MessagePurposes.FeeDueAlert, m.Purpose);
            Assert.Equal("+919876543210", m.WhatsAppNumber);
            Assert.Null(m.Email);                                                      // WhatsApp only
            Assert.Equal(new[] { "Asha Rao", "Ravi Rao", "School of " + SchoolA, "December 2026", "1800", "28 Dec 2026" }, m.WhatsApp!.BodyParameters);   // 600 + 400 + 300 + 500
            Assert.Null(m.WhatsApp.ButtonParameter);
            var row = Assert.Single(r.Repo.Log);
            Assert.Equal(("SENT", "FEE_DUE", Dec1), (row.Status, row.AlertType, row.PeriodKey));
            Assert.Equal(Dec1, r.Repo.Settings[0].LastFeeDueAlertRunMonth);
        }

        [Fact]
        public async Task Paise_are_kept_and_a_whole_amount_has_none()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Owes(SchoolA, "S1", ("2026-12-10", 1000.50m, 0));
            await r.Service().RunTickAsync(default);
            Assert.Equal("1000.50", r.Dispatcher.Sent.Single().WhatsApp!.BodyParameters[4]);
        }

        [Fact]
        public async Task Arrears_from_earlier_academic_years_are_added_but_only_for_students_who_have_a_due_this_month()
        {
            var r = new Rig { UseEarlier = true };
            r.Repo.Settings.Add(On(SchoolA));
            r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0));
            r.Owes(SchoolA, "OLDYEARONLY", ("2027-01-10", 1000, 0));                  // nothing due this month
            r.Earlier.Owed["S1"] = 300m; r.Earlier.Owed["OLDYEARONLY"] = 9999m;
            await r.Service().RunTickAsync(default);
            var m = Assert.Single(r.Dispatcher.Sent);
            Assert.Equal("1300", m.WhatsApp!.BodyParameters[4]);
            Assert.Equal(new[] { "S1" }, r.Earlier.Asked);                            // the earlier years are asked about the candidates only
        }

        // ------------------------------------------------------------------ one per student per month
        [Fact]
        public async Task A_second_tick_or_two_ticks_at_once_never_send_a_student_twice_in_the_month()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            for (var i = 0; i < 5; i++) r.Owes(SchoolA, "S" + i, ("2026-12-10", 100 + i, 0));
            var a = r.Service(); var b = r.Service();
            await Task.WhenAll(a.RunTickAsync(default), b.RunTickAsync(default));
            await a.RunTickAsync(default);
            r.Clock = At(new DateOnly(2026, 12, 20), 14, 0);
            await b.RunTickAsync(default);
            Assert.Equal(5, r.Dispatcher.Sent.Count);
            Assert.Equal(5, r.Repo.Log.Count);
        }

        [Fact]
        public async Task After_the_months_full_run_only_failed_notices_are_retried_not_students_who_appear_later()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0));
            await r.Service().RunTickAsync(default);
            r.Owes(SchoolA, "LATER", ("2026-12-20", 500, 0));
            await r.Service().RunTickAsync(default);
            Assert.Equal(new[] { "S1" }, r.Repo.Log.Select(l => l.StudentId));
            Assert.True(r.Repo.Asks.Last().RetryOnly);
        }

        // ------------------------------------------------------------------ who may be messaged
        [Theory]
        [InlineData("noconsent", AlertSkipReasons.NoConsent)]
        [InlineData("nonumber", AlertSkipReasons.NoNumber)]
        [InlineData("badnumber", AlertSkipReasons.NoNumber)]
        [InlineData("inactive", AlertSkipReasons.Inactive)]
        [InlineData("merged", AlertSkipReasons.Inactive)]
        [InlineData("noguardian", AlertSkipReasons.NoGuardian)]
        public async Task A_guardian_who_may_not_be_messaged_is_skipped_with_a_reason_once(string kind, string reason)
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA));
            r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0)).Guardian = kind switch
            {
                "noconsent" => Guard(consent: false),
                "nonumber" => Guard(number: null),
                "badnumber" => Guard(number: "12345"),
                "inactive" => Guard(status: 2),
                "merged" => Guard(merged: 9),
                _ => null,
            };
            await r.Service().RunTickAsync(default); await r.Service().RunTickAsync(default);
            Assert.Empty(r.Dispatcher.Sent);
            var row = Assert.Single(r.Repo.Log);
            Assert.Equal(("SKIPPED", reason), (row.Status, row.SkipReason));
        }

        [Fact]
        public async Task An_inactive_or_not_enrolled_student_and_another_schools_students_are_never_messaged()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Repo.Settings.Add(new TbSchoolNotificationSettings { SchoolId = SchoolB });
            r.Owes(SchoolA, "GONE", ("2026-12-10", 1000, 0)).Active = false;
            r.Owes(SchoolA, "NOTENROLLED", ("2026-12-10", 1000, 0)).Enrolled = false;
            r.Owes(SchoolB, "OTHER", ("2026-12-10", 1000, 0));
            r.Owes(SchoolA, "OK", ("2026-12-10", 1000, 0));
            await r.Service().RunTickAsync(default);
            Assert.Equal(new[] { "OK" }, r.Repo.Log.Select(l => l.StudentId));
            Assert.All(r.Dispatcher.Sent, m => Assert.Equal(SchoolA, m.SchoolId));
            Assert.All(r.Repo.Asks, a => Assert.Equal(SchoolA, a.School));
        }

        [Fact]
        public async Task A_school_with_the_fees_feature_locked_sends_nothing_and_the_check_names_that_school()
        {
            var r = new Rig { Open = (_, _) => false };
            r.Repo.Settings.Add(On(SchoolA)); r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0));
            await r.Service().RunTickAsync(default);
            Assert.Empty(r.Dispatcher.Sent);
            Assert.Equal((SchoolA, FeatureCodes.Fees), Assert.Single(r.Asked));
        }

        // ------------------------------------------------------------------ failures never spread
        [Fact]
        public async Task A_failed_delivery_is_retried_at_later_ticks_up_to_the_cap_and_then_left_alone()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0));
            r.Dispatcher.Answer = _ => new[] { new DeliveryOutcome(5, "WHATSAPP", "FAILED", "META_131026") };
            for (var i = 0; i < 6; i++) await r.Service().RunTickAsync(default);
            Assert.Equal(3, r.Dispatcher.Sent.Count);
            var row = Assert.Single(r.Repo.Log);
            Assert.Equal(("FAILED", (short)3), (row.Status, row.Attempts));
        }

        [Fact]
        public async Task A_dispatcher_that_throws_is_a_failed_row_and_the_tick_finishes_the_other_students()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0)); r.Owes(SchoolA, "S2", ("2026-12-10", 1000, 0));
            r.Dispatcher.Throws = true;
            var result = await r.Service().RunTickAsync(default);
            Assert.Equal(2, result.Failed);
            Assert.All(r.Repo.Log, l => Assert.Equal("FAILED", l.Status));
        }

        [Fact]
        public async Task A_channel_switched_off_is_skipped_and_not_retried_and_the_setting_exists_for_this_purpose()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Owes(SchoolA, "S1", ("2026-12-10", 1000, 0));
            r.Dispatcher.Answer = _ => new[] { new DeliveryOutcome(6, "WHATSAPP", "SKIPPED", "CHANNEL_OFF") };
            await r.Service().RunTickAsync(default); await r.Service().RunTickAsync(default);
            Assert.Single(r.Dispatcher.Sent);
            Assert.Equal(("SKIPPED", "CHANNEL_OFF"), (r.Repo.Log.Single().Status, r.Repo.Log.Single().SkipReason));
            var opts = new ParentAccountsOptions(); opts.Channels["FEE_DUE_ALERT"] = "EMAIL";
            Assert.False(opts.ChannelAllowed(MessagePurposes.FeeDueAlert, "WHATSAPP"));
            Assert.True(new ParentAccountsOptions().ChannelAllowed(MessagePurposes.FeeDueAlert, "WHATSAPP"));
        }

        [Fact]
        public async Task A_school_whose_run_fails_does_not_stop_the_next_school()
        {
            var r = new Rig();
            r.Repo.Settings.Add(On(SchoolA)); r.Repo.Settings.Add(On(SchoolB));
            r.Owes(SchoolA, "A1", ("2026-12-10", 1000, 0)); r.Owes(SchoolB, "B1", ("2026-12-10", 1000, 0));
            r.Repo.FailCandidatesFor = SchoolA;
            var result = await r.Service().RunTickAsync(default);
            Assert.Equal(1, result.SchoolsFailed);
            Assert.Equal(SchoolB, Assert.Single(r.Dispatcher.Sent).SchoolId);
        }

        [Fact]
        public async Task A_notice_that_cannot_read_its_settings_yet_does_not_stop_the_other_kind()
        {
            // the fee columns do not exist yet (script 42 not run): the read fails, the tick still returns and says nothing is wrong with the absence pass
            var r = new Rig { };
            r.Repo.FailFeeSettingsRead = true;
            var result = await r.Service().RunTickAsync(default);
            Assert.Equal(0, result.SchoolsFailed);
            Assert.Empty(r.Dispatcher.Sent);
        }

        [Fact]
        public async Task A_big_school_is_done_over_several_ticks_and_the_month_is_marked_finished_only_at_the_end()
        {
            var r = new Rig { Options = new ParentNoticesOptions { Enabled = true, MaxPerSchoolPerTick = 2 } };
            r.Repo.Settings.Add(On(SchoolA));
            for (var i = 0; i < 5; i++) r.Owes(SchoolA, "S" + i, ("2026-12-10", 100, 0));
            await r.Service().RunTickAsync(default);
            Assert.Equal(2, r.Dispatcher.Sent.Count); Assert.Null(r.Repo.Settings[0].LastFeeDueAlertRunMonth);
            await r.Service().RunTickAsync(default);
            Assert.Equal(4, r.Dispatcher.Sent.Count); Assert.Null(r.Repo.Settings[0].LastFeeDueAlertRunMonth);
            await r.Service().RunTickAsync(default);
            Assert.Equal(5, r.Dispatcher.Sent.Count); Assert.Equal(Dec1, r.Repo.Settings[0].LastFeeDueAlertRunMonth);
            await r.Service().RunTickAsync(default);
            Assert.Equal(5, r.Dispatcher.Sent.Count);
            Assert.Equal(5, r.Dispatcher.Sent.Select(m => m.GuardianId + "|" + m.WhatsApp!.BodyParameters[1]).Count());
        }

        [Fact]
        public async Task The_log_has_counts_and_school_ids_only_never_a_number_a_name_or_an_amount()
        {
            var r = new Rig { UseEarlier = true };
            r.Repo.Settings.Add(On(SchoolA)); r.Repo.Settings.Add(On(SchoolB));
            r.Owes(SchoolA, "S1", ("2026-12-10", 4321, 0)).First = "Secretname";
            r.Owes(SchoolA, "S2", ("2026-12-10", 1000, 0)).Guardian = Guard(consent: false);
            r.Owes(SchoolB, "S3", ("2026-12-10", 1000, 0));
            r.Repo.FailCandidatesFor = SchoolB;
            await r.Service().RunTickAsync(default);
            var all = r.Log.All;
            Assert.NotEmpty(all);
            foreach (var secret in new[] { "9876543210", "919876543210", "Secretname", "Asha", "Ravi", "4321", "4500", "Secret Name", "marked absent", "is due" }) Assert.DoesNotContain(secret, all);
            Assert.Contains("sent=1", all);
        }

        // ------------------------------------------------------------------ the school's own switch (settings service)
        private sealed class SettingsLog : ILogger<NotificationSettingsService>
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel logLevel) => true;
            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) { }
        }
        private static NotificationSettingsService SettingsService(TbSchoolNotificationSettings existing) =>
            new(Fake.Of<INotificationRepository>(new()
            {
                ["GetSettingsForUpdateAsync"] = (Func<object?[], object?>)(_ => existing),
                ["SaveChangesAsync"] = (Func<object?[], object?>)(_ => 1),
            }), new SettingsLog());

        [Fact]
        public async Task The_school_can_choose_the_day_and_time_and_leaving_them_out_changes_nothing()
        {
            var row = new TbSchoolNotificationSettings { SchoolId = SchoolA };
            var on = await SettingsService(row).SaveAsync(SchoolA, 1, new NotificationSettingsRequest { FeeReminderSendTime = "09:00", FeeDueAlertEnabled = true, FeeDueAlertDay = 28, FeeDueAlertSendTime = "08:45" }, default);
            Assert.True(on.Data!.FeeDueAlertEnabled); Assert.Equal(28, on.Data.FeeDueAlertDay); Assert.Equal("08:45", on.Data.FeeDueAlertSendTime);
            Assert.Equal(((short)28, new TimeOnly(8, 45)), (row.FeeDueAlertDay, row.FeeDueAlertSendTime));
            var older = await SettingsService(row).SaveAsync(SchoolA, 1, new NotificationSettingsRequest { FeeReminderSendTime = "09:00" }, default);   // an older client
            Assert.True(row.FeeDueAlertEnabled); Assert.Equal(28, older.Data!.FeeDueAlertDay);
            var fresh = new TbSchoolNotificationSettings { SchoolId = SchoolB };
            await SettingsService(fresh).SaveAsync(SchoolB, 1, new NotificationSettingsRequest { FeeReminderSendTime = "09:00" }, default);
            Assert.False(fresh.FeeDueAlertEnabled);
        }

        [Theory] [InlineData(0)] [InlineData(29)] [InlineData(31)] [InlineData(-1)]
        public async Task A_day_outside_1_to_28_is_refused_and_nothing_changes(int day)
        {
            var row = new TbSchoolNotificationSettings { SchoolId = SchoolA };
            var reply = await SettingsService(row).SaveAsync(SchoolA, 1, new NotificationSettingsRequest { FeeReminderSendTime = "09:00", FeeDueAlertEnabled = true, FeeDueAlertDay = day }, default);
            Assert.Equal(400, reply.StatusCode);
            Assert.False(row.FeeDueAlertEnabled); Assert.Equal((short)1, row.FeeDueAlertDay);
        }

        [Theory] [InlineData("25:00")] [InlineData("10")] [InlineData("")]
        public async Task A_bad_fee_notice_time_is_refused(string bad)
        {
            var row = new TbSchoolNotificationSettings { SchoolId = SchoolA };
            var reply = await SettingsService(row).SaveAsync(SchoolA, 1, new NotificationSettingsRequest { FeeReminderSendTime = "09:00", FeeDueAlertEnabled = true, FeeDueAlertSendTime = bad }, default);
            Assert.Equal(400, reply.StatusCode);
            Assert.False(row.FeeDueAlertEnabled);
        }

        [Fact]
        public void Script_42_adds_the_columns_with_every_school_off_and_checks_the_day()
        {
            var dir = new DirectoryInfo(AppContext.BaseDirectory);
            while (dir != null && !File.Exists(Path.Combine(dir.FullName, "Docs", "smss-parent-alerts-c-RUN-ME.sql"))) dir = dir.Parent;
            Assert.NotNull(dir);
            var sql = File.ReadAllText(Path.Combine(dir!.FullName, "Docs", "smss-parent-alerts-c-RUN-ME.sql"));
            Assert.Contains("fee_due_alert_enabled        boolean  NOT NULL DEFAULT false", sql);
            Assert.Contains("fee_due_alert_day BETWEEN 1 AND 28", sql);
            Assert.Contains("script 41", sql, StringComparison.OrdinalIgnoreCase);
        }
    }
}
