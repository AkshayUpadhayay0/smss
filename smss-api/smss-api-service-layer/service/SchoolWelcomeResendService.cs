using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;

namespace smss_api_service_layer.service
{
    /// <summary>
    /// "Resend welcome". The order matters: the password is changed first (the existing PasswordResetService, so the hash, the first-login flag, the revoked sessions and the audit row are the same as any
    /// other reset), then each channel is tried on its own, so one failing never stops or undoes the other, and nothing already saved is rolled back. If the email fails the password is already changed, so
    /// the Super Admin can simply resend (up to 3 times in 24 hours, counted from the audit rows this writes: no extra table). The password exists only in a local variable between the reset and the
    /// email: it is never in the response, the WhatsApp message, the delivery log, the audit row or any log line (logs carry ids and error types only).
    /// </summary>
    public class SchoolWelcomeResendService : ISchoolWelcomeResendService
    {
        public const int MaxResendsPer24Hours = 3;
        /// <summary>Every resend's audit row starts with this; it is also what the limit counts.</summary>
        public const string ReasonPrefix = "Resend welcome";
        private const string PlatformSchoolMessage = "This is the platform's own school. It has no School Admin welcome to resend.";

        private readonly ISchoolWelcomeResendRepository _repo;
        private readonly IPasswordResetService _reset;
        private readonly IEmailService _email;
        private readonly ISchoolWelcomeNotifier _welcome;
        private readonly IConfiguration _config;
        private readonly ILogger<SchoolWelcomeResendService> _logger;
        private readonly IBackgroundTaskQueue? _queue;

        public SchoolWelcomeResendService(ISchoolWelcomeResendRepository repo, IPasswordResetService reset, IEmailService email, ISchoolWelcomeNotifier welcome,
            IConfiguration config, ILogger<SchoolWelcomeResendService> logger, IBackgroundTaskQueue? queue = null)
        {
            _repo = repo; _reset = reset; _email = email; _welcome = welcome; _config = config; _logger = logger; _queue = queue;
        }

        public async Task<ApiResponse<SchoolWelcomePreviewDto>> GetPreviewAsync(string schoolId, CancellationToken ct)
        {
            try
            {
                var target = await _repo.GetTargetAsync(schoolId?.Trim() ?? "", ct);
                if (target == null) return Fail<SchoolWelcomePreviewDto>(404, "School not found.");
                if (target.IsPlatformSchool) return Fail<SchoolWelcomePreviewDto>(403, PlatformSchoolMessage);
                var used = await _repo.CountResendsSinceAsync(target.SchoolId, ReasonPrefix, DateTime.UtcNow.AddHours(-24), ct);
                return new ApiResponse<SchoolWelcomePreviewDto>
                {
                    Status = true, StatusCode = 200, Message = "Successfully fetched",
                    Data = new SchoolWelcomePreviewDto
                    {
                        SchoolId = target.SchoolId, SchoolName = target.SchoolName,
                        MaskedEmail = DeliveryText.MaskRecipient(EmailOf(target)), MaskedWhatsApp = DeliveryText.MaskRecipient(target.WhatsAppNumber),
                        ResendsLeftIn24Hours = Math.Max(0, MaxResendsPer24Hours - used), MaxResendsPer24Hours = MaxResendsPer24Hours,
                    },
                };
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<SchoolWelcomePreviewDto>(ex, "reading the welcome targets"); }
        }

        public async Task<ApiResponse<SchoolWelcomeResendResultDto>> ResendAsync(string schoolId, long callerUserId, IReadOnlyCollection<string> callerRoles, CancellationToken ct)
        {
            try
            {
                var target = await _repo.GetTargetAsync(schoolId?.Trim() ?? "", ct);
                if (target == null) return Fail<SchoolWelcomeResendResultDto>(404, "School not found.");
                if (target.IsPlatformSchool) return Fail<SchoolWelcomeResendResultDto>(403, PlatformSchoolMessage);
                if (target.AdminUserId == null || string.IsNullOrWhiteSpace(target.AdminLoginId))
                    return Fail<SchoolWelcomeResendResultDto>(409, "This school has no School Admin login, so there is nothing to resend.");

                var used = await _repo.CountResendsSinceAsync(target.SchoolId, ReasonPrefix, DateTime.UtcNow.AddHours(-24), ct);
                if (used >= MaxResendsPer24Hours)
                    return Fail<SchoolWelcomeResendResultDto>(429, $"The welcome has already been resent {MaxResendsPer24Hours} times for this school in the last 24 hours. Please try again later.");

                // 1. The new temporary password: the existing reset (it refuses an inactive school or login with its own safe message)
                var reset = await _reset.ResetAsync(new PasswordResetCaller(callerUserId, null, callerRoles), new ResetPasswordRequest { LoginId = target.AdminLoginId, Reason = ReasonPrefix + " (result pending)" }, ct);
                if (!reset.Status || reset.Data == null) return Fail<SchoolWelcomeResendResultDto>(reset.StatusCode, reset.Message);
                var password = reset.Data.TemporaryPassword;

                // 2 and 3. Each channel on its own: a failure of one never touches the other or the saved password
                var email = await SendEmailAsync(target, password, ct);
                var whatsApp = await StartWhatsAppAsync(target);

                await RecordResultAsync(target, callerUserId, whatsApp, email);

                var left = Math.Max(0, MaxResendsPer24Hours - used - 1);
                _logger.LogInformation("Welcome resent for school {SchoolId} by user {UserId}: whatsapp={WhatsApp}, email={Email}", target.SchoolId, callerUserId, whatsApp.Status, email.Status);
                return new ApiResponse<SchoolWelcomeResendResultDto>
                {
                    Status = true, StatusCode = 200, Message = Summary(whatsApp, email),
                    Data = new SchoolWelcomeResendResultDto { SchoolId = target.SchoolId, WhatsApp = whatsApp, Email = email, ResendsLeftIn24Hours = left },
                };
            }
            catch (OperationCanceledException) { throw; }
            catch (Exception ex) { return Error<SchoolWelcomeResendResultDto>(ex, "resending the welcome"); }
        }

        private static string? EmailOf(WelcomeResendTarget t) =>
            !string.IsNullOrWhiteSpace(t.PrimaryContactEmail) ? t.PrimaryContactEmail.Trim() : string.IsNullOrWhiteSpace(t.SchoolEmail) ? null : t.SchoolEmail.Trim();

        private async Task<WelcomeChannelResultDto> SendEmailAsync(WelcomeResendTarget target, string password, CancellationToken ct)
        {
            var to = EmailOf(target);
            if (to == null || PhoneNumbers.EmailError(to, "x") != null) return new() { Status = "SKIPPED", Code = "NO_EMAIL" };
            try
            {
                var (subject, html) = EmailTemplates.SchoolWelcomeResent(target.SchoolName, target.SchoolId, target.AdminLoginId!, password, _config["Email:LoginUrl"]);
                await _email.SendAsync(to, subject, html, ct);
                return new() { Status = "SENT" };
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // the error TYPE only: its text could quote the address
                _logger.LogWarning("The resent welcome email for school {SchoolId} could not be sent ({Error})", target.SchoolId, ex.GetType().Name);
                return new() { Status = "FAILED", Code = "EMAIL_FAILED" };
            }
        }

        /// <summary>Queued like the registration's: Meta's timeout never holds up the answer. WhatsApp only; the notifier carries the school name and id, never the password.</summary>
        private async Task<WelcomeChannelResultDto> StartWhatsAppAsync(WelcomeResendTarget target)
        {
            try
            {
                var (id, userId, name, number) = (target.SchoolId, target.AdminUserId!.Value, target.SchoolName, string.IsNullOrWhiteSpace(target.WhatsAppNumber) ? null : target.WhatsAppNumber);
                if (_queue != null) _queue.Enqueue((sp, token) => sp.GetRequiredService<ISchoolWelcomeNotifier>().SendAsync(id, userId, name, number, token));
                else await _welcome.SendAsync(id, userId, name, number, CancellationToken.None);
                // With no number the notifier still writes the SKIPPED delivery row, so the log shows it
                return number == null ? new() { Status = "SKIPPED", Code = "NO_NUMBER" } : new() { Status = "QUEUED" };
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning("The resent welcome WhatsApp message for school {SchoolId} could not be queued ({Error})", target.SchoolId, ex.GetType().Name);
                return new() { Status = "FAILED", Code = "QUEUE_FAILED" };
            }
        }

        /// <summary>The audit row the reset wrote gets the per-channel result. A problem here is logged and changes nothing else.</summary>
        private async Task RecordResultAsync(WelcomeResendTarget target, long callerUserId, WelcomeChannelResultDto whatsApp, WelcomeChannelResultDto email)
        {
            try
            {
                await _repo.SetResendResultAsync(target.AdminUserId!.Value, callerUserId, ReasonPrefix, $"{ReasonPrefix}: whatsapp={Label(whatsApp)}, email={Label(email)}", CancellationToken.None);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning("The result of the welcome resend for school {SchoolId} could not be written to the audit row ({Error})", target.SchoolId, ex.GetType().Name);
            }
        }

        private static string Label(WelcomeChannelResultDto r) => r.Code == null ? r.Status : $"{r.Status}({r.Code})";

        private static string Summary(WelcomeChannelResultDto whatsApp, WelcomeChannelResultDto email) =>
            email.Status == "SENT" && whatsApp.Status != "FAILED" ? "A new temporary password was set and emailed. The WhatsApp message is on its way."
            : email.Status == "SKIPPED" ? "A new temporary password was set, but the school has no valid email address, so it was not sent. Add one to the school record, then resend."
            : email.Status != "SENT" ? "A new temporary password was set, but the email could not be sent. Resend to try again."
            : "A new temporary password was set and emailed, but the WhatsApp message could not be queued.";

        private static ApiResponse<T> Fail<T>(int code, string message) => new() { Status = false, StatusCode = code, Message = message, Data = default };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError("Error while {Action} ({Error})", action, ex.GetType().Name);
            return Fail<T>(500, "Something went wrong. Please try again later.");
        }
    }
}
