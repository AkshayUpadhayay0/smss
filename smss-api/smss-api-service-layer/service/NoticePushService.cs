using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using smss_api_db_layer.@interface;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// The notice push (Docs/parent-push-notifications-design.md): a published notice goes once to each user of its audience who has a registered device. The audience is the
    /// in-app rule (<see cref="NoticeService.Tiers"/>). Only the title is sent. A notice published at night waits for 07:00; a notice is never taken twice, so edits never re-send.
    /// </summary>
    public class NoticePushService : INoticePushService
    {
        public const string Title = "New notice";
        /// <summary>A notice that could not be taken within this time (server down, switch off) is dropped, not sent late.</summary>
        public static readonly TimeSpan MaxAge = TimeSpan.FromHours(48);
        private const int MaxBody = 300;

        private readonly INotificationRepository _repo;
        private readonly IFcmSender _fcm;
        private readonly TimeProvider _clock;
        private readonly IOptions<FirebaseOptions> _firebase;
        private readonly ILogger<NoticePushService> _logger;
        private readonly IFeatureAccessService? _features;

        public NoticePushService(INotificationRepository repo, IFcmSender fcm, TimeProvider clock, IOptions<FirebaseOptions> firebase, ILogger<NoticePushService> logger, IFeatureAccessService? features = null)
        {
            _repo = repo; _fcm = fcm; _clock = clock; _firebase = firebase; _logger = logger; _features = features;
        }

        public async Task<FeeReminderTickResult> RunTickAsync(CancellationToken ct)
        {
            var result = new FeeReminderTickResult();
            if (!_firebase.Value.PushEnabled) return result;
            var nowUtc = _clock.GetUtcNow().UtcDateTime;
            var today = SchoolClock.DateOf(nowUtc);
            if (PushClock.IsQuiet(PushClock.IndiaTimeOfDay(nowUtc, today))) return result;

            var notices = await _repo.GetNoticesToPushAsync(nowUtc - MaxAge, ct);
            // schools with a notice to take, and schools with an earlier send of today still open
            var schools = notices.Select(n => n.SchoolId).Concat(await _repo.GetSchoolsWithOpenNoticeRowsAsync(today, FeeReminderService.MaxAttempts, !_firebase.Value.DryRun, ct))
                .Distinct(StringComparer.Ordinal).ToList();
            result.SchoolsChecked = schools.Count;
            if (schools.Count == 0) return result;
            if (!_fcm.TryEnsureReady(out var reason))
            {
                _logger.LogError("Notice notifications are due for {Count} school(s) but cannot be sent: {Reason}", schools.Count, reason);
                result.NotReady = true;
                return result;
            }

            foreach (var schoolId in schools)
            {
                ct.ThrowIfCancellationRequested();
                try
                {
                    if (_features != null && !await _features.IsOpenAsync(schoolId, FeatureCodes.Notices, ct)) continue;
                    await RunSchoolAsync(schoolId, notices.Where(n => n.SchoolId == schoolId).ToList(), today, nowUtc, result, ct);
                }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex)
                {
                    result.SchoolsFailed++;
                    _logger.LogError(ex, "Notice notification run failed for school {SchoolId}; the other schools continue", schoolId);
                }
                finally { _repo.ClearTracking(); }
            }
            return result;
        }

        private async Task RunSchoolAsync(string schoolId, List<NoticeToPush> notices, DateOnly today, DateTime nowUtc, FeeReminderTickResult total, CancellationToken ct)
        {
            if (!await _repo.TryLockSchoolRunAsync(schoolId, ct)) { total.SchoolsSkippedLocked++; return; }
            try
            {
                if (notices.Count > 0)
                {
                    var audience = (await _repo.GetDeviceUserAudienceAsync(schoolId, ct)).Select(u => (u.UserId, Tiers: NoticeService.Tiers(u.Facts))).ToList();
                    foreach (var n in notices)
                    {
                        var users = audience.Where(u => u.Tiers.Contains(n.Audience)).Select(u => u.UserId).ToArray();
                        var body = n.Title.Length <= MaxBody ? n.Title : n.Title[..MaxBody];
                        await _repo.CreateNoticeLogRowsAsync(schoolId, n.NoticeId, today, NotificationTypes.Notice, Title, body, users, ct);
                    }
                }

                var rows = await _repo.GetOpenLogRowsAsync(schoolId, today, NotificationTypes.Notice, FeeReminderService.MaxAttempts, includeDryRun: !_firebase.Value.DryRun, ct);
                if (rows.Count == 0) return;
                var active = (await _repo.GetActiveNoticeIdsAsync(schoolId, rows.Where(r => r.NoticeId != null).Select(r => r.NoticeId!.Value).Distinct().ToArray(), ct)).ToHashSet();
                var open = rows.Where(r => r.NoticeId != null && active.Contains(r.NoticeId.Value)).ToList();
                if (open.Count == 0) return;

                var school = new FeeReminderTickResult();
                await PushDelivery.SendAsync(_repo, _fcm, _firebase.Value.DryRun, schoolId, open, _ => NotificationTypes.Notice, nowUtc, school, ct);
                total.SchoolsRun++;
                total.Sent += school.Sent; total.NoDevice += school.NoDevice; total.Failed += school.Failed; total.DryRun += school.DryRun;
                _logger.LogInformation("Notice notification run for school {SchoolId}: eligible={Eligible} sent={Sent} failed={Failed} noDevice={NoDevice} dryRun={DryRun}",
                    schoolId, open.Count, school.Sent, school.Failed, school.NoDevice, school.DryRun);
            }
            finally { await _repo.UnlockSchoolRunAsync(schoolId); }
        }
    }
}
