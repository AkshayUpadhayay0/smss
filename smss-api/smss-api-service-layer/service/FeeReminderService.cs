using Microsoft.Extensions.Logging;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    public static class NotificationTypes
    {
        /// <summary>The log row of one parent's combined message.</summary>
        public const string FeeReminder = "FEE_REMINDER";
        /// <summary>The data payload of a message: what the most urgent thing in it is.</summary>
        public const string FeeOverdue = "FEE_OVERDUE", FeeDue = "FEE_DUE";
    }

    public static class PushStatuses
    {
        public const string Pending = "PENDING", Sent = "SENT", Failed = "FAILED", NoDevice = "NO_DEVICE", DryRun = "DRY_RUN";
    }

    /// <summary>One child as the message speaks about it. A date is null when there is nothing of that kind (or, for an earlier year's arrears, when it is not known).</summary>
    public record FeeChild(string StudentId, string Name, bool Overdue, DateOnly? OverdueSince, bool DueToday, DateOnly? DueSoon);

    /// <summary>The words of a parent's fee message: child names and due dates, NEVER an amount (Docs/parent-push-notifications-design.md section 1).</summary>
    public static class FeeReminderText
    {
        public const string TitleOverdue = "Fee overdue", TitleToday = "Fee due today", TitleSoon = "Fee due soon";
        private const string Closing = " Open the app for details.";
        private const int NamesBudget = 180, MaxName = 30;

        public static (string Title, string Body) Compose(IReadOnlyList<FeeChild> children)
        {
            var sections = new List<(string Label, List<string> Entries)>
            {
                ("Overdue: ", children.Where(c => c.Overdue).Select(c => Entry(c.Name, c.OverdueSince)).ToList()),
                ("Due today: ", children.Where(c => c.DueToday).Select(c => Entry(c.Name, null)).ToList()),
                ("Due soon: ", children.Where(c => c.DueSoon != null).Select(c => Entry(c.Name, c.DueSoon)).ToList())
            }.Where(x => x.Entries.Count > 0).ToList();
            var title = children.Any(c => c.Overdue) ? TitleOverdue : children.Any(c => c.DueToday) ? TitleToday : TitleSoon;
            var each = NamesBudget / Math.Max(1, sections.Count);
            return (title, string.Join(" ", sections.Select(x => x.Label + Fit(x.Entries, each) + ".")) + Closing);
        }

        private static string Entry(string name, DateOnly? date)
        {
            var n = name.Trim();
            if (n.Length > MaxName) n = n[..MaxName];
            return date is { } d ? $"{n} ({d.ToString("d MMM", System.Globalization.CultureInfo.InvariantCulture)})" : n;
        }

        /// <summary>As many whole entries as fit (always at least one), then "and N more".</summary>
        private static string Fit(List<string> entries, int budget)
        {
            var used = 1;
            var length = entries[0].Length;
            while (used < entries.Count && length + 2 + entries[used].Length <= budget) length += 2 + entries[used++].Length;
            var text = string.Join(", ", entries.Take(used));
            return used == entries.Count ? text : $"{text} and {entries.Count - used} more";
        }
    }

    /// <summary>
    /// The fee push to PARENTS: up to three times a day, one combined message per primary guardian. The first message of the day carries overdue, due today and due soon;
    /// the later ones carry overdue only. "Overdue" is NOT defined here: it is the Student module's own grouped query (<see cref="IStudentRepository.GetFeeAggregatesAsync"/>:
    /// still owed and due date before the given day); grace and the optional day cap only move the days it is asked about. Nothing goes out before 07:00 or after 21:00.
    /// </summary>
    public class FeeReminderService : IFeeReminderService
    {
        public const short MaxAttempts = 3;
        private const int AggregateChunk = 500;
        private const int SendBatchRows = 250;
        private const string DryRunNote = "Dry run: validated by FCM, not delivered.";

        private readonly INotificationRepository _repo;
        private readonly IStudentRepository _students;
        private readonly IFcmSender _fcm;
        private readonly TimeProvider _clock;
        private readonly Microsoft.Extensions.Options.IOptions<FirebaseOptions> _firebase;
        private readonly ILogger<FeeReminderService> _logger;
        private readonly IFeatureAccessService? _features;

        public FeeReminderService(INotificationRepository repo, IStudentRepository students, IFcmSender fcm, TimeProvider clock,
            Microsoft.Extensions.Options.IOptions<FirebaseOptions> firebase, ILogger<FeeReminderService> logger, IEarlierYearDuesRepository? earlier = null, IFeatureAccessService? features = null)
        {
            _features = features;
            _earlier = earlier;
            _repo = repo;
            _students = students;
            _fcm = fcm;
            _clock = clock;
            _firebase = firebase;
            _logger = logger;
        }

        // ------------------------------------------------------------------ the tick

        private enum Action { None, FullRun, Retry }

        /// <summary>A slot's run is allowed up to one tick after 21:00, so a 21:00 time is not lost between two ticks.</summary>
        private static readonly TimeOnly QuietFrom = NotificationRules.LatestPush.AddMinutes(10);

        public async Task<FeeReminderTickResult> RunTickAsync(CancellationToken ct)
        {
            var result = new FeeReminderTickResult();
            if (!_firebase.Value.PushEnabled) return result;
            var nowUtc = _clock.GetUtcNow().UtcDateTime;
            var today = SchoolClock.DateOf(nowUtc);
            var timeNow = IndiaTimeOfDay(nowUtc, today);

            var enabled = await _repo.GetEnabledSettingsAsync(ct);
            result.SchoolsChecked = enabled.Count;
            var due = enabled.Select(s => (s.SchoolId, Action: Decide(s, today, timeNow).Action)).Where(x => x.Action != Action.None).ToList();
            if (due.Count == 0) return result;

            // One clear error per run, nothing sent. The API itself has already started fine.
            if (!_fcm.TryEnsureReady(out var reason))
            {
                _logger.LogError("Fee reminders are due for {Count} school(s) but cannot be sent: {Reason}", due.Count, reason);
                result.NotReady = true;
                return result;
            }

            foreach (var (schoolId, _) in due)
            {
                ct.ThrowIfCancellationRequested();
                try
                {
                    // Fees locked: no reminder for this school (parents could not see or pay anything in the app)
                    if (_features != null && !await _features.IsOpenAsync(schoolId, FeatureCodes.Fees, ct)) continue;
                    await RunSchoolAsync(schoolId, today, nowUtc, timeNow, result, ct);
                }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex)
                {
                    result.SchoolsFailed++;
                    _logger.LogError(ex, "Fee reminder run failed for school {SchoolId}; the other schools continue", schoolId);
                }
                finally { _repo.ClearTracking(); }
            }
            return result;
        }

        /// <summary>
        /// The latest reminder time that has passed wins: not yet run today = the full run of that time (also the catch-up after downtime: earlier missed times are not made up);
        /// a later time than the last one run = its run; otherwise a retry of what failed. Times saved before the 07:00 to 21:00 rule are moved inside it.
        /// </summary>
        private static (Action Action, short Slot) Decide(TbSchoolNotificationSettings s, DateOnly today, TimeOnly timeNow)
        {
            if (!s.FeeReminderEnabled || timeNow < NotificationRules.EarliestPush || timeNow >= QuietFrom) return (Action.None, 0);
            var times = new TimeOnly?[] { s.FeeReminderSendTime, s.FeeReminderTime2, s.FeeReminderTime3 }
                .Select((t, i) => (Slot: (short)(i + 1), Time: t is { } v ? Clamp(v) : (TimeOnly?)null)).Where(x => x.Time != null).ToList();
            var passed = times.Where(x => x.Time <= timeNow).OrderBy(x => x.Time).ThenBy(x => x.Slot).LastOrDefault();
            if (passed.Time == null) return (Action.None, 0);
            if (s.LastFeeReminderRunDate is not { } last || last < today) return (Action.FullRun, passed.Slot);
            var done = s.LastFeeReminderSlot ?? 1;
            var doneTime = times.FirstOrDefault(x => x.Slot == done).Time ?? Clamp(s.FeeReminderSendTime);
            return passed.Slot != done && passed.Time > doneTime ? (Action.FullRun, passed.Slot) : (Action.Retry, done);
        }

        private static TimeOnly Clamp(TimeOnly t) =>
            t < NotificationRules.EarliestPush ? NotificationRules.EarliestPush : t > NotificationRules.LatestPush ? NotificationRules.LatestPush : t;

        private async Task RunSchoolAsync(string schoolId, DateOnly today, DateTime nowUtc, TimeOnly timeNow, FeeReminderTickResult result, CancellationToken ct)
        {
            if (!await _repo.TryLockSchoolRunAsync(schoolId, ct)) { result.SchoolsSkippedLocked++; return; }
            try
            {
                // Re-read under the lock: another instance may just have finished this school's day
                _repo.ClearTracking();
                var settings = await _repo.GetSettingsForUpdateAsync(schoolId, ct);
                if (settings == null) return;
                var (action, slot) = Decide(settings, today, timeNow);
                if (action == Action.None) return;

                // This run's own counters, so the one log line below describes this school only
                var school = new FeeReminderTickResult();
                int eligible;
                string mode;
                if (action == Action.FullRun)
                {
                    mode = "full";
                    eligible = 0;
                    var yearId = await _repo.GetCurrentAcademicYearIdAsync(schoolId, ct);
                    if (yearId != null)
                    {
                        var firstOfDay = settings.LastFeeReminderRunDate is not { } ran || ran < today;
                        var pushes = await BuildPushesAsync(schoolId, yearId.Value, settings, today, firstOfDay, ct);
                        eligible = pushes.Count;
                        await _repo.CreateParentLogRowsAsync(schoolId, today, NotificationTypes.FeeReminder, slot, pushes, ct);
                    }
                    await SendOpenRowsAsync(schoolId, today, nowUtc, school, ct);
                    settings.LastFeeReminderRunDate = today;
                    settings.LastFeeReminderSlot = slot;
                    settings.UpdatedAt = DateTime.UtcNow;
                    await _repo.SaveChangesAsync(ct);
                    result.SchoolsRun++;
                }
                else
                {
                    mode = "retry";
                    eligible = await SendOpenRowsAsync(schoolId, today, nowUtc, school, ct); // a retry's "eligible" = the rows still open
                    result.SchoolsRetried++;
                }
                result.Sent += school.Sent; result.NoDevice += school.NoDevice; result.Failed += school.Failed; result.DryRun += school.DryRun;

                // ONE line per school run: counts only. Never a student name, a token or the message text.
                // A retry tick that found nothing open (every tick after the send time visits the school) says nothing, so the log is not flooded every 5 minutes.
                if (mode == "full" || eligible > 0)
                    _logger.LogInformation("Fee reminder run for school {SchoolId} ({Mode}): eligible={Eligible} sent={Sent} failed={Failed} noDevice={NoDevice} dryRun={DryRun}",
                        schoolId, mode, eligible, school.Sent, school.Failed, school.NoDevice, school.DryRun);
            }
            finally { await _repo.UnlockSchoolRunAsync(schoolId); }
        }

        // ------------------------------------------------------------------ who is told what

        private readonly IEarlierYearDuesRepository? _earlier;

        private async Task<List<ParentPush>> BuildPushesAsync(string schoolId, long yearId, TbSchoolNotificationSettings settings, DateOnly today, bool firstOfDay, CancellationToken ct)
        {
            var recipients = await _repo.GetFeeRecipientsAsync(schoolId, yearId, UserTypes.Guardian, ct);
            if (recipients.Count == 0) return new();
            var cutoff = today.AddDays(-Math.Max(0, (int)settings.FeeReminderGraceDays));
            // with a cap, only a due date missed within the last N days still counts; a newer missed installment starts it again
            DateOnly? windowStart = settings.FeeOverdueMaxDays is { } cap ? today.AddDays(-cap) : null;
            // 0 due-soon days = the school gets nothing before or on the due date, as before
            var before = firstOfDay ? (int)settings.FeeDueSoonDays : 0;
            var yearStart = _earlier == null ? null : await _earlier.GetYearStartAsync(schoolId, yearId, ct);

            var children = new Dictionary<string, FeeChild>(StringComparer.Ordinal);
            foreach (var chunk in recipients.DistinctBy(r => r.StudentId).Chunk(AggregateChunk))
            {
                var ids = chunk.Select(e => e.StudentId).ToList();
                var aggregates = await _students.GetFeeAggregatesAsync(schoolId, yearId, ids, cutoff, ct, windowStart);
                // an installment still unpaid from an EARLIER year counts as overdue too
                var earlier = new HashSet<string>(StringComparer.Ordinal);
                if (_earlier != null && yearStart != null)
                {
                    var starts = ids.Select(_ => yearStart.Value).ToList();
                    var all = (await _earlier.GetOutstandingAsync(schoolId, ids, starts, cutoff, ct)).GroupBy(r => r.StudentId).ToDictionary(g => g.Key, g => g.Sum(r => r.OverdueCount));
                    var old = windowStart == null ? null
                        : (await _earlier.GetOutstandingAsync(schoolId, ids, starts, windowStart.Value, ct)).GroupBy(r => r.StudentId).ToDictionary(g => g.Key, g => g.Sum(r => r.OverdueCount));
                    foreach (var (id, count) in all) if (count > (old?.GetValueOrDefault(id) ?? 0)) earlier.Add(id);
                }
                var unpaid = (await _students.GetFeeDueRowsAsync(schoolId, yearId, ids, ct)).Where(d => d.AmountPaid < d.AmountDue).ToLookup(d => d.StudentId, d => d.DueDate, StringComparer.Ordinal);

                foreach (var r in chunk)
                {
                    var dates = unpaid[r.StudentId].OrderBy(d => d).ToList();
                    var overdue = (aggregates.TryGetValue(r.StudentId, out var a) && a.OverdueCount > 0) || earlier.Contains(r.StudentId);
                    var since = dates.Where(d => d < cutoff && (windowStart == null || d >= windowStart)).Select(d => (DateOnly?)d).FirstOrDefault();
                    var dueToday = before > 0 && dates.Contains(today);
                    var soon = dates.Where(d => d > today && d <= today.AddDays(before)).Select(d => (DateOnly?)d).FirstOrDefault();
                    if (overdue || dueToday || soon != null) children[r.StudentId] = new FeeChild(r.StudentId, r.FirstName, overdue, overdue ? since : null, dueToday, soon);
                }
            }

            return recipients.Where(r => children.ContainsKey(r.StudentId)).GroupBy(r => r.UserId).Select(g =>
            {
                var own = g.Select(r => children[r.StudentId]).ToList();
                var (title, body) = FeeReminderText.Compose(own);
                return new ParentPush(g.Key, title, body, own.Select(c => c.StudentId).ToArray());
            }).ToList();
        }

        public async Task<ApiResponse<FeeReminderPreviewDto>> PreviewAsync(string? schoolId, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(schoolId)) return Reply<FeeReminderPreviewDto>(400, TenantMessages.NoSchool, null);
            try
            {
                var today = SchoolClock.Today();
                var settings = await _repo.GetSettingsAsync(schoolId, ct) ?? new TbSchoolNotificationSettings { SchoolId = schoolId };
                var dto = new FeeReminderPreviewDto { Date = today, GraceDays = settings.FeeReminderGraceDays };
                var yearId = await _repo.GetCurrentAcademicYearIdAsync(schoolId, ct);
                if (yearId != null)
                {
                    var pushes = await BuildPushesAsync(schoolId, yearId.Value, settings, today, true, ct);
                    var devices = pushes.Count == 0 ? new List<ActiveDevice>() : await _repo.GetActiveDevicesAsync(schoolId, pushes.Select(p => p.UserId).ToArray(), ct);
                    var withDevice = devices.Select(d => d.UserId).ToHashSet();
                    dto.ParentsToRemind = pushes.Count;
                    dto.StudentsToRemind = pushes.SelectMany(p => p.StudentIds).Distinct().Count();
                    dto.WithDevice = pushes.Count(p => withDevice.Contains(p.UserId));
                    dto.WithoutDevice = dto.ParentsToRemind - dto.WithDevice;
                }
                return Reply(200, "Successfully fetched", dto);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error while previewing fee reminders for school {SchoolId}", schoolId);
                return Reply<FeeReminderPreviewDto>(500, "Something went wrong. Please try again later.", null);
            }
        }

        // ------------------------------------------------------------------ sending

        /// <summary>Sends every open row of the school's day and returns how many rows it handled.</summary>
        private async Task<int> SendOpenRowsAsync(string schoolId, DateOnly today, DateTime nowUtc, FeeReminderTickResult result, CancellationToken ct)
        {
            var rows = await _repo.GetOpenLogRowsAsync(schoolId, today, NotificationTypes.FeeReminder, MaxAttempts, includeDryRun: !_firebase.Value.DryRun, ct);
            foreach (var batch in rows.Chunk(SendBatchRows))
            {
                ct.ThrowIfCancellationRequested();
                var userIds = batch.Where(r => r.UserId != null).Select(r => r.UserId!.Value).Distinct().ToArray();
                var devices = userIds.Length == 0 ? new List<ActiveDevice>() : await _repo.GetActiveDevicesAsync(schoolId, userIds, ct);
                var byUser = devices.GroupBy(d => d.UserId).ToDictionary(g => g.Key, g => g.ToList());

                // one message per (row, device); remember which row each belongs to
                var messages = new List<FcmMessage>();
                var owners = new List<TbPushNotificationLog>();
                foreach (var row in batch)
                {
                    if (row.UserId is long uid && byUser.TryGetValue(uid, out var own))
                        foreach (var d in own) { messages.Add(new FcmMessage(d.Token, row.Title, row.Body, row.Title == FeeReminderText.TitleOverdue ? NotificationTypes.FeeOverdue : NotificationTypes.FeeDue)); owners.Add(row); }
                    else
                    {
                        row.Status = PushStatuses.NoDevice;
                        row.DevicesTargeted = 0; row.DevicesSucceeded = 0;
                        row.ErrorSummary = null;
                        result.NoDevice++;
                    }
                }

                var deadTokens = new List<string>();
                if (messages.Count > 0)
                {
                    var results = await _fcm.SendAsync(messages, ct);
                    var perRow = owners.Distinct().ToDictionary(r => r, _ => new List<FcmResult>());
                    for (var i = 0; i < messages.Count; i++)
                    {
                        perRow[owners[i]].Add(results[i]);
                        if (results[i].Kind == FcmResultKind.InvalidToken) deadTokens.Add(messages[i].Token);
                    }
                    foreach (var (row, rs) in perRow) Apply(row, rs, nowUtc, result);
                }

                // statuses first, then the dead-token clean-up: if the second fails, the log is still right
                await _repo.SaveChangesAsync(ct);
                if (deadTokens.Count > 0) await _repo.DeactivateTokensAsync(deadTokens.Distinct().ToArray(), ct);
            }
            return rows.Count;
        }

        private void Apply(TbPushNotificationLog row, List<FcmResult> rs, DateTime nowUtc, FeeReminderTickResult result)
        {
            row.AttemptCount++;
            row.DevicesTargeted = (short)rs.Count;
            row.DevicesSucceeded = (short)rs.Count(r => r.Kind == FcmResultKind.Success);
            if (row.DevicesSucceeded > 0)
            {
                if (_firebase.Value.DryRun)
                {
                    // Validated, not delivered: DRY_RUN never counts as sent, so a real run the same day still sends (and updates this row in place)
                    row.Status = PushStatuses.DryRun;
                    row.SentAt = null;
                    row.ErrorSummary = DryRunNote;
                    result.DryRun++;
                    return;
                }
                row.Status = PushStatuses.Sent;
                row.SentAt = nowUtc;
                row.ErrorSummary = null;
                result.Sent++;
                return;
            }
            row.Status = PushStatuses.Failed;
            var transient = rs.Any(r => r.Kind == FcmResultKind.Transient);
            var code = rs.Select(r => r.ErrorCode).FirstOrDefault(c => !string.IsNullOrEmpty(c));
            if (transient)
                row.ErrorSummary = Trim("Temporary delivery problem" + (code != null ? $" ({code})" : "") + (row.AttemptCount >= MaxAttempts ? "; no more retries today." : "; will retry."));
            else
            {
                // Dead tokens or a permanent refusal: retrying the same thing today cannot help
                row.AttemptCount = Math.Max(row.AttemptCount, MaxAttempts);
                row.ErrorSummary = Trim("No device accepted the notification" + (code != null ? $" ({code})" : "") + ".");
            }
            result.Failed++;
        }

        private static string Trim(string s) => s.Length <= 500 ? s : s[..500];

        // ------------------------------------------------------------------ helpers

        /// <summary>The India wall-clock time of an instant, derived from the shared SchoolClock (no second time-zone definition).</summary>
        private static TimeOnly IndiaTimeOfDay(DateTime utc, DateOnly indiaDate) =>
            TimeOnly.FromTimeSpan(utc - SchoolClock.StartOfDayUtc(indiaDate));

        private static ApiResponse<T> Reply<T>(int code, string message, T? data) =>
            new() { Status = code is >= 200 and < 300, StatusCode = code, Message = message, Data = data };
    }
}
