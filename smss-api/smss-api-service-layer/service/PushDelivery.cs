using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>When a push may go out (India time): 07:00 to 21:00, shared by every push job.</summary>
    public static class PushClock
    {
        /// <summary>A run is allowed up to one tick after 21:00, so a 21:00 time is not lost between two ticks.</summary>
        private static readonly TimeOnly QuietFrom = NotificationRules.LatestPush.AddMinutes(10);

        public static bool IsQuiet(TimeOnly now) => now < NotificationRules.EarliestPush || now >= QuietFrom;

        /// <summary>A time saved before the 07:00 to 21:00 rule is moved inside it.</summary>
        public static TimeOnly Clamp(TimeOnly t) =>
            t < NotificationRules.EarliestPush ? NotificationRules.EarliestPush : t > NotificationRules.LatestPush ? NotificationRules.LatestPush : t;

        /// <summary>The India wall-clock time of an instant, derived from the shared SchoolClock (no second time-zone definition).</summary>
        public static TimeOnly IndiaTimeOfDay(DateTime utc, DateOnly indiaDate) => TimeOnly.FromTimeSpan(utc - SchoolClock.StartOfDayUtc(indiaDate));
    }

    /// <summary>Sends log rows to their users' devices and records what happened on each row. Every push job goes through here.</summary>
    public static class PushDelivery
    {
        private const int BatchRows = 250;
        private const string DryRunNote = "Dry run: validated by FCM, not delivered.";

        public static async Task SendAsync(INotificationRepository repo, IFcmSender fcm, bool dryRun, string schoolId, IReadOnlyCollection<TbPushNotificationLog> rows,
            Func<TbPushNotificationLog, string> dataType, DateTime nowUtc, FeeReminderTickResult result, CancellationToken ct)
        {
            foreach (var batch in rows.Chunk(BatchRows))
            {
                ct.ThrowIfCancellationRequested();
                var userIds = batch.Where(r => r.UserId != null).Select(r => r.UserId!.Value).Distinct().ToArray();
                var devices = userIds.Length == 0 ? new List<ActiveDevice>() : await repo.GetActiveDevicesAsync(schoolId, userIds, ct);
                var byUser = devices.GroupBy(d => d.UserId).ToDictionary(g => g.Key, g => g.ToList());

                // one message per (row, device); remember which row each belongs to
                var messages = new List<FcmMessage>();
                var owners = new List<TbPushNotificationLog>();
                foreach (var row in batch)
                {
                    if (row.UserId is long uid && byUser.TryGetValue(uid, out var own))
                        foreach (var d in own) { messages.Add(new FcmMessage(d.Token, row.Title, row.Body, dataType(row))); owners.Add(row); }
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
                    var results = await fcm.SendAsync(messages, ct);
                    var perRow = owners.Distinct().ToDictionary(r => r, _ => new List<FcmResult>());
                    for (var i = 0; i < messages.Count; i++)
                    {
                        perRow[owners[i]].Add(results[i]);
                        if (results[i].Kind == FcmResultKind.InvalidToken) deadTokens.Add(messages[i].Token);
                    }
                    foreach (var (row, rs) in perRow) Apply(row, rs, dryRun, nowUtc, result);
                }

                // statuses first, then the dead-token clean-up: if the second fails, the log is still right
                await repo.SaveChangesAsync(ct);
                if (deadTokens.Count > 0) await repo.DeactivateTokensAsync(deadTokens.Distinct().ToArray(), ct);
            }
        }

        private static void Apply(TbPushNotificationLog row, List<FcmResult> rs, bool dryRun, DateTime nowUtc, FeeReminderTickResult result)
        {
            const short max = FeeReminderService.MaxAttempts;
            row.AttemptCount++;
            row.DevicesTargeted = (short)rs.Count;
            row.DevicesSucceeded = (short)rs.Count(r => r.Kind == FcmResultKind.Success);
            if (row.DevicesSucceeded > 0)
            {
                if (dryRun)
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
                row.ErrorSummary = Trim("Temporary delivery problem" + (code != null ? $" ({code})" : "") + (row.AttemptCount >= max ? "; no more retries today." : "; will retry."));
            else
            {
                // Dead tokens or a permanent refusal: retrying the same thing today cannot help
                row.AttemptCount = Math.Max(row.AttemptCount, max);
                row.ErrorSummary = Trim("No device accepted the notification" + (code != null ? $" ({code})" : "") + ".");
            }
            result.Failed++;
        }

        private static string Trim(string s) => s.Length <= 500 ? s : s[..500];
    }
}
