using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using smss_api_db_layer.@interface;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// The absence push to the primary guardian (Docs/parent-push-notifications-design.md): the same rules as the WhatsApp absence alert (once per student per day, approved leave
    /// skipped, from the school's absence time on; a late mark goes out at the next tick), with its own switch, log and lock, so neither channel can block or repeat the other.
    /// </summary>
    public class AbsentPushService : IAbsentPushService
    {
        public const string Title = "Marked absent";

        private readonly INotificationRepository _repo;
        private readonly IFcmSender _fcm;
        private readonly TimeProvider _clock;
        private readonly IOptions<FirebaseOptions> _firebase;
        private readonly ILogger<AbsentPushService> _logger;
        private readonly IFeatureAccessService? _features;

        public AbsentPushService(INotificationRepository repo, IFcmSender fcm, TimeProvider clock, IOptions<FirebaseOptions> firebase, ILogger<AbsentPushService> logger, IFeatureAccessService? features = null)
        {
            _repo = repo; _fcm = fcm; _clock = clock; _firebase = firebase; _logger = logger; _features = features;
        }

        public static string Body(string firstName, DateOnly date) =>
            $"{(firstName.Trim().Length > 60 ? firstName.Trim()[..60] : firstName.Trim())} was marked absent today ({date.ToString("d MMM", System.Globalization.CultureInfo.InvariantCulture)}). Open the app for details.";

        public async Task<FeeReminderTickResult> RunTickAsync(CancellationToken ct)
        {
            var result = new FeeReminderTickResult();
            if (!_firebase.Value.PushEnabled) return result;
            var nowUtc = _clock.GetUtcNow().UtcDateTime;
            var today = SchoolClock.DateOf(nowUtc);
            var timeNow = PushClock.IndiaTimeOfDay(nowUtc, today);
            if (PushClock.IsQuiet(timeNow)) return result;

            var enabled = await _repo.GetAbsentPushSettingsAsync(ct);
            result.SchoolsChecked = enabled.Count;
            var due = enabled.Where(s => timeNow >= PushClock.Clamp(s.AbsentAlertSendTime)).ToList();
            if (due.Count == 0) return result;
            if (!_fcm.TryEnsureReady(out var reason))
            {
                _logger.LogError("Absence notifications are due for {Count} school(s) but cannot be sent: {Reason}", due.Count, reason);
                result.NotReady = true;
                return result;
            }

            foreach (var settings in due)
            {
                ct.ThrowIfCancellationRequested();
                try
                {
                    if (_features != null && !await _features.IsOpenAsync(settings.SchoolId, FeatureCodes.Attendance, ct)) continue;
                    await RunSchoolAsync(settings.SchoolId, today, nowUtc, result, ct);
                }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex)
                {
                    result.SchoolsFailed++;
                    _logger.LogError(ex, "Absence notification run failed for school {SchoolId}; the other schools continue", settings.SchoolId);
                }
                finally { _repo.ClearTracking(); }
            }
            return result;
        }

        private async Task RunSchoolAsync(string schoolId, DateOnly today, DateTime nowUtc, FeeReminderTickResult total, CancellationToken ct)
        {
            if (!await _repo.TryLockSchoolRunAsync(schoolId, ct)) { total.SchoolsSkippedLocked++; return; }
            try
            {
                var absent = await _repo.GetAbsentRecipientsAsync(schoolId, today, UserTypes.Guardian, ct);
                if (absent.Count == 0) return;
                await _repo.CreateStudentLogRowsAsync(schoolId, today, NotificationTypes.Absent, Title,
                    absent.Select(a => (a, Body(a.FirstName, today))).ToList(), ct);
                // only for students who are STILL absent: a mark corrected to present is not sent by a later retry
                var still = absent.Select(a => a.StudentId).ToHashSet(StringComparer.Ordinal);
                var rows = (await _repo.GetOpenLogRowsAsync(schoolId, today, NotificationTypes.Absent, FeeReminderService.MaxAttempts, includeDryRun: !_firebase.Value.DryRun, ct))
                    .Where(r => r.StudentId != null && still.Contains(r.StudentId)).ToList();
                if (rows.Count == 0) return;

                var school = new FeeReminderTickResult();
                await PushDelivery.SendAsync(_repo, _fcm, _firebase.Value.DryRun, schoolId, rows, _ => NotificationTypes.Absent, nowUtc, school, ct);
                total.SchoolsRun++;
                total.Sent += school.Sent; total.NoDevice += school.NoDevice; total.Failed += school.Failed; total.DryRun += school.DryRun;
                // counts only: never a student name, a token or the message text
                _logger.LogInformation("Absence notification run for school {SchoolId}: eligible={Eligible} sent={Sent} failed={Failed} noDevice={NoDevice} dryRun={DryRun}",
                    schoolId, rows.Count, school.Sent, school.Failed, school.NoDevice, school.DryRun);
            }
            finally { await _repo.UnlockSchoolRunAsync(schoolId); }
        }
    }
}
