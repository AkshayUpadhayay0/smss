using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// Internal notification emails. A singleton, because it holds the daily count. Each recipient gets their own message with its own time limit,
    /// so one bad address or a slow server never stops the next one. Failures are logged by error type only (the text can quote an address).
    /// The daily count (Notifications:DailyEmailLimit, default 50, counted per message) is in memory: it starts again when the API restarts.
    /// </summary>
    public sealed class TeamNotifier : ITeamNotifier
    {
        public const string RecipientsKey = "Notifications:InternalRecipients";
        public const string DailyLimitKey = "Notifications:DailyEmailLimit";
        public const int DefaultDailyLimit = 50;

        private readonly IBackgroundTaskQueue _queue;
        private readonly IConfiguration _config;
        private readonly ILogger<TeamNotifier> _logger;
        private readonly Func<DateOnly> _today;
        private readonly TimeSpan _sendTimeout;
        private readonly object _gate = new();
        private DateOnly _day;
        private int _used;

        public TeamNotifier(IBackgroundTaskQueue queue, IConfiguration config, ILogger<TeamNotifier> logger)
            : this(queue, config, logger, SchoolClock.Today, TimeSpan.FromSeconds(20)) { }

        /// <summary>For tests: the day and the per-recipient time limit can be set.</summary>
        public TeamNotifier(IBackgroundTaskQueue queue, IConfiguration config, ILogger<TeamNotifier> logger, Func<DateOnly> today, TimeSpan sendTimeout)
        {
            _queue = queue; _config = config; _logger = logger; _today = today; _sendTimeout = sendTimeout;
        }

        public void Enquiry(TeamEnquiryNotice notice) => Send(() => EmailTemplates.TeamEnquiry(notice, AdminLink("/enquiries")));

        public void Registration(TeamRegistrationNotice notice) => Send(() => EmailTemplates.TeamRegistration(notice, AdminLink("/school-registrations")));

        // Never throws: the visitor's request has already succeeded
        private void Send(Func<(string Subject, string Html)> build)
        {
            try
            {
                var recipients = _config.GetSection(RecipientsKey).GetChildren()
                    .Select(c => c.Value?.Trim()).Where(v => !string.IsNullOrEmpty(v)).Select(v => v!)
                    .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
                if (recipients.Count == 0)
                {
                    _logger.LogWarning("No team notification was sent: {Key} is empty", RecipientsKey);
                    return;
                }

                var (subject, html) = build();
                _queue.Enqueue((services, stopping) => DeliverAsync(services.GetRequiredService<IEmailService>(), recipients, subject, html, stopping));
            }
            catch (Exception ex)
            {
                _logger.LogWarning("A team notification could not be queued ({Error})", ex.GetType().Name);
            }
        }

        private async Task DeliverAsync(IEmailService email, List<string> recipients, string subject, string html, CancellationToken stopping)
        {
            foreach (var to in recipients)
            {
                if (!TryTakeFromDailyLimit())
                {
                    _logger.LogWarning("The daily limit of team notification emails is reached; one was not sent");
                    continue;
                }
                try
                {
                    using var limit = CancellationTokenSource.CreateLinkedTokenSource(stopping);
                    limit.CancelAfter(_sendTimeout);
                    // WaitAsync: the limit holds even if the sender does not watch the token
                    await email.SendAsync(to, subject, html, limit.Token).WaitAsync(limit.Token);
                }
                catch (Exception ex) when (!stopping.IsCancellationRequested)
                {
                    _logger.LogWarning("A team notification email failed ({Error})", ex.GetType().Name);
                }
            }
        }

        // An attempt counts, whether or not the mail server accepts it
        private bool TryTakeFromDailyLimit()
        {
            var limit = int.TryParse(_config[DailyLimitKey], out var v) && v >= 0 ? v : DefaultDailyLimit;
            lock (_gate)
            {
                var today = _today();
                if (today != _day) { _day = today; _used = 0; }
                if (_used >= limit) return false;
                _used++;
                return true;
            }
        }

        // The web app's address is the one in Email:LoginUrl; without a usable one the email simply has no link
        private string? AdminLink(string path) =>
            Uri.TryCreate(_config["Email:LoginUrl"], UriKind.Absolute, out var url) && (url.Scheme == Uri.UriSchemeHttps || url.Scheme == Uri.UriSchemeHttp)
                ? url.GetLeftPart(UriPartial.Authority) + path
                : null;
    }
}
