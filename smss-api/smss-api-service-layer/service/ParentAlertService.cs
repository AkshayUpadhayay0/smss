using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// The automatic WhatsApp notices to a student's PRIMARY guardian. Stage B: "parent_student_absent" (absent today). Stage C: "parent_fee_due" (an unpaid installment falls due this month). Stage A (the admission message)
    /// is sent from the admission itself, not from this job. Everything is opt-in twice (ParentNotices:Enabled, then each school's own switch), and the school id of every read and every message comes from the settings /
    /// student rows read from the database, never from a request. A send problem is a FAILED / SKIPPED row and a counted log line; it never reaches attendance or fee saving (this job only READS those tables).
    /// The log carries counts and school ids only: no number, no name, no amount, no message text.
    /// </summary>
    public class ParentAlertService : IParentAlertService
    {
        private readonly IParentAlertRepository _repo;
        private readonly IParentMessageDispatcher _dispatcher;
        private readonly ParentNoticesOptions _options;
        private readonly TimeProvider _clock;
        private readonly ILogger<ParentAlertService> _logger;
        private readonly IFeatureAccessService? _features;
        private readonly IEarlierYearDuesRepository? _earlier;

        public ParentAlertService(IParentAlertRepository repo, IParentMessageDispatcher dispatcher, IOptions<ParentNoticesOptions> options, TimeProvider clock, ILogger<ParentAlertService> logger,
            IFeatureAccessService? features = null, IEarlierYearDuesRepository? earlier = null)
        {
            _repo = repo; _dispatcher = dispatcher; _options = options.Value; _clock = clock; _logger = logger; _features = features; _earlier = earlier;
        }

        public async Task<ParentAlertTickResult> RunTickAsync(CancellationToken ct)
        {
            var result = new ParentAlertTickResult();
            if (!_options.Enabled) { result.Disabled = true; return result; }

            var nowUtc = _clock.GetUtcNow().UtcDateTime;
            var today = SchoolClock.DateOf(nowUtc);                                    // the India date: an absence notice is only ever for TODAY
            var timeNow = TimeOnly.FromTimeSpan(nowUtc - SchoolClock.StartOfDayUtc(today));

            // each kind of notice is its own pass, so a failure in one never stops the other
            await PassAsync(await SafeAsync(() => _repo.GetAbsentEnabledSettingsAsync(ct)), s => timeNow >= s.AbsentAlertSendTime, FeatureCodes.Attendance,
                (id, r) => RunAbsentSchoolAsync(id, today, timeNow, r, ct), result, ct);
            await PassAsync(await SafeAsync(() => _repo.GetFeeDueEnabledSettingsAsync(ct)), s => FeeDueIsDue(s, today, timeNow), FeatureCodes.Fees,
                (id, r) => RunFeeDueSchoolAsync(id, today, timeNow, r, ct), result, ct);
            return result;
        }

        private async Task<List<TbSchoolNotificationSettings>> SafeAsync(Func<Task<List<TbSchoolNotificationSettings>>> read)
        {
            try { return await read(); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError("Parent notices could not read the school settings ({Error})", ex.GetType().Name);   // e.g. the migration has not been run yet
                return new();
            }
        }

        private async Task PassAsync(List<TbSchoolNotificationSettings> schools, Func<TbSchoolNotificationSettings, bool> due, string feature,
            Func<string, ParentAlertTickResult, Task> run, ParentAlertTickResult result, CancellationToken ct)
        {
            result.SchoolsChecked += schools.Count;
            foreach (var s in schools.Where(due))
            {
                ct.ThrowIfCancellationRequested();
                try
                {
                    // The feature is locked: the school's parents see none of it in the app either, so no notice
                    if (_features != null && !await _features.IsOpenAsync(s.SchoolId, feature, ct)) continue;
                    await run(s.SchoolId, result);
                }
                catch (OperationCanceledException) { throw; }
                catch (Exception ex)
                {
                    result.SchoolsFailed++;
                    _logger.LogError("Parent notices failed for school {SchoolId} ({Error}); the other schools continue", s.SchoolId, ex.GetType().Name);
                }
                finally { _repo.ClearTracking(); }
            }
        }

        // ------------------------------------------------------------------ absence today

        private async Task RunAbsentSchoolAsync(string schoolId, DateOnly today, TimeOnly timeNow, ParentAlertTickResult total, CancellationToken ct)
        {
            // re-read the school's own settings (tracked): the list above may be a moment old
            _repo.ClearTracking();
            var settings = await _repo.GetSettingsForUpdateAsync(schoolId, ct);
            if (settings == null || !settings.AbsentAlertEnabled || timeNow < settings.AbsentAlertSendTime) return;

            var activeId = await _repo.GetActiveStatusIdAsync(ct);
            if (activeId == null) return;
            var schoolName = await _repo.GetSchoolNameAsync(schoolId, ct);
            if (string.IsNullOrWhiteSpace(schoolName)) return;
            var maxAttempts = _options.SafeMaxAttempts;

            var counts = new ParentAlertTickResult();
            var candidates = await _repo.GetAbsentCandidatesAsync(schoolId, today, maxAttempts, _options.SafeMaxPerSchoolPerTick, ct);
            foreach (var c in candidates)
            {
                ct.ThrowIfCancellationRequested();
                await HandleAsync(schoolId, c.StudentId, c.Guardian, AlertTypes.Absent, today, activeId.Value, maxAttempts, counts,
                    number => new ParentMessage(schoolId, c.Guardian!.GuardianId, null, ParentTemplateCodes.StudentAbsent, MessagePurposes.AbsentAlert,
                        number, ParentTemplates.StudentAbsent(ParentAlertRecipients.GuardianName(c.Guardian), ParentAlertRecipients.StudentName(c), schoolName, today), null, null), ct);
            }

            if (settings.LastAbsentAlertRunDate != today)
            {
                settings.LastAbsentAlertRunDate = today; settings.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);
            }
            Finish(total, counts, "Absence", schoolId);
        }

        // ------------------------------------------------------------------ fee due this month

        /// <summary>The send day has come: later days of the month make up a missed day at any time of day; the send day itself waits for the send time.</summary>
        private static bool FeeDueIsDue(TbSchoolNotificationSettings s, DateOnly today, TimeOnly timeNow) =>
            today.Day > s.FeeDueAlertDay || (today.Day == s.FeeDueAlertDay && timeNow >= s.FeeDueAlertSendTime);

        private async Task RunFeeDueSchoolAsync(string schoolId, DateOnly today, TimeOnly timeNow, ParentAlertTickResult total, CancellationToken ct)
        {
            _repo.ClearTracking();
            var settings = await _repo.GetSettingsForUpdateAsync(schoolId, ct);
            if (settings == null || !settings.FeeDueAlertEnabled || !FeeDueIsDue(settings, today, timeNow)) return;

            var monthStart = new DateOnly(today.Year, today.Month, 1);                 // the notice's period: one message per student per India month
            var monthEnd = monthStart.AddMonths(1).AddDays(-1);
            var activeId = await _repo.GetActiveStatusIdAsync(ct);
            var yearId = await _repo.GetCurrentAcademicYearIdAsync(schoolId, ct);
            var schoolName = await _repo.GetSchoolNameAsync(schoolId, ct);
            if (activeId == null || yearId == null || string.IsNullOrWhiteSpace(schoolName)) return;
            var maxAttempts = _options.SafeMaxAttempts;
            var take = _options.SafeMaxPerSchoolPerTick;

            // The month's full run happens once; later ticks of the month only retry notices that FAILED
            var retryOnly = settings.LastFeeDueAlertRunMonth == monthStart;
            var counts = new ParentAlertTickResult();
            var candidates = await _repo.GetFeeDueCandidatesAsync(schoolId, yearId.Value, monthStart, monthEnd, maxAttempts, retryOnly, take, ct);
            var earlier = await EarlierYearOutstandingAsync(schoolId, yearId.Value, candidates, ct);

            foreach (var c in candidates)
            {
                ct.ThrowIfCancellationRequested();
                var amount = c.Outstanding + (earlier.TryGetValue(c.StudentId, out var older) ? older : 0m);
                await HandleAsync(schoolId, c.StudentId, c.Guardian, AlertTypes.FeeDue, monthStart, activeId.Value, maxAttempts, counts,
                    number => new ParentMessage(schoolId, c.Guardian!.GuardianId, null, ParentTemplateCodes.FeeDue, MessagePurposes.FeeDueAlert,
                        number, ParentTemplates.FeeDue(ParentAlertRecipients.GuardianName(c.Guardian), ParentAlertRecipients.StudentName(c), schoolName, monthStart, amount, c.LastDueThisMonth), null, null), ct);
            }

            // finished = a full run that did not hit the per-tick cap (a capped run continues at the next tick)
            if (!retryOnly && candidates.Count < take)
            {
                settings.LastFeeDueAlertRunMonth = monthStart; settings.UpdatedAt = DateTime.UtcNow;
                await _repo.SaveChangesAsync(ct);
            }
            Finish(total, counts, "Fee due", schoolId);
        }

        /// <summary>
        /// What each of these students still owes from EARLIER academic years (the dues stay in their own year; this is only read). It is part of "arrears" in the amount, the same figure the push reminder and the Fee screens count.
        /// Without that repository (a test, or a build that has none) arrears from earlier years are left out.
        /// </summary>
        private async Task<Dictionary<string, decimal>> EarlierYearOutstandingAsync(string schoolId, long yearId, IReadOnlyList<FeeDueCandidate> candidates, CancellationToken ct)
        {
            var sums = new Dictionary<string, decimal>(StringComparer.Ordinal);
            if (_earlier == null || candidates.Count == 0) return sums;
            var yearStart = await _earlier.GetYearStartAsync(schoolId, yearId, ct);
            if (yearStart == null) return sums;
            var ids = candidates.Select(c => c.StudentId).ToList();
            var rows = await _earlier.GetOutstandingAsync(schoolId, ids, ids.Select(_ => yearStart.Value).ToList(), DateOnly.MinValue, ct);
            foreach (var r in rows) sums[r.StudentId] = sums.GetValueOrDefault(r.StudentId) + r.Outstanding;
            return sums;
        }

        // ------------------------------------------------------------------ shared

        private void Finish(ParentAlertTickResult total, ParentAlertTickResult counts, string kind, string schoolId)
        {
            total.SchoolsRun++; total.Sent += counts.Sent; total.Skipped += counts.Skipped; total.Failed += counts.Failed;
            // one line per school run that did something: counts only. A tick that found nothing new says nothing, so the log is not flooded every few minutes.
            if (counts.Sent + counts.Skipped + counts.Failed > 0)
                _logger.LogInformation("{Kind} notices for school {SchoolId}: sent={Sent} skipped={Skipped} failed={Failed}", kind, schoolId, counts.Sent, counts.Skipped, counts.Failed);
        }

        /// <summary>One student's notice: judge the guardian, claim the notice (only the claimer sends), send through the dispatcher, record the result. Nothing in here can throw out of the tick.</summary>
        private async Task HandleAsync(string schoolId, string studentId, AlertGuardianRow? guardian, string type, DateOnly period, int activeId, short maxAttempts,
            ParentAlertTickResult counts, Func<string, ParentMessage> build, CancellationToken ct)
        {
            try
            {
                var reason = ParentAlertRecipients.Evaluate(guardian, activeId, out var number);
                if (reason != null)
                {
                    // recorded once (so the next tick does not look at this student again); nothing is sent
                    if (await _repo.ClaimAsync(schoolId, studentId, guardian?.GuardianId, type, period, AlertTypes.Skipped, reason, maxAttempts, ct) != null) counts.Skipped++;
                    return;
                }
                var alertId = await _repo.ClaimAsync(schoolId, studentId, guardian!.GuardianId, type, period, AlertTypes.Pending, null, maxAttempts, ct);
                if (alertId == null) return;                                           // already claimed by another tick / instance: it sends, we do not

                // on a retry the new delivery row points at the failed attempt, so the message is counted once
                var previous = await PreviousDeliveryAsync(schoolId, alertId.Value, ct);
                var (status, skip, deliveryId) = await SendAsync(build(number!) with { ResendOfDeliveryId = previous }, ct);
                // a failed try that wrote no row keeps the earlier one, so the next try still joins the same chain
                await _repo.CompleteAsync(alertId.Value, status, skip, deliveryId ?? (status == AlertTypes.Failed ? previous : null), ct);
                if (status == AlertTypes.Sent) counts.Sent++; else if (status == AlertTypes.Skipped) counts.Skipped++; else counts.Failed++;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                counts.Failed++;
                _logger.LogWarning("A {Type} notice for school {SchoolId} could not be handled ({Error})", type, schoolId, ex.GetType().Name);   // the type only: its text could quote a number
            }
        }

        /// <summary>Only for counting: if it cannot be read the notice is still sent, just not linked.</summary>
        private async Task<long?> PreviousDeliveryAsync(string schoolId, long alertId, CancellationToken ct)
        {
            try { return await _repo.GetDeliveryIdAsync(schoolId, alertId, ct); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning("The earlier attempt of a notice for school {SchoolId} could not be read ({Error})", schoolId, ex.GetType().Name);
                return null;
            }
        }

        /// <summary>Sends through the dispatcher (which writes the delivery-log row and never throws) and maps its answer to the alert log's status.</summary>
        private async Task<(string Status, string? SkipReason, long? DeliveryId)> SendAsync(ParentMessage message, CancellationToken ct)
        {
            IReadOnlyList<DeliveryOutcome> outcomes;
            try { outcomes = await _dispatcher.SendAsync(message, ct); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning("The notice {Template} could not be handed to the sender ({Error})", message.TemplateCode, ex.GetType().Name);
                return (AlertTypes.Failed, null, null);
            }
            var wa = outcomes.FirstOrDefault(o => o.Channel == "WHATSAPP");
            if (wa == null) return (AlertTypes.Skipped, "NO_CHANNEL", null);
            return wa.Status switch
            {
                "SENT" or "LOGGED" or "DELIVERED" or "READ" => (AlertTypes.Sent, null, wa.DeliveryId),
                "SKIPPED" => (AlertTypes.Skipped, Trim(wa.ErrorCode ?? "SKIPPED"), wa.DeliveryId),
                _ => (AlertTypes.Failed, null, wa.DeliveryId),
            };
        }

        private static string Trim(string s) => s.Length <= 30 ? s : s[..30];
    }
}
