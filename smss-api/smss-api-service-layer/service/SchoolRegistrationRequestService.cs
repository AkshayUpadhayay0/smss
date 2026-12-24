using System.ComponentModel.DataAnnotations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Npgsql;
using smss_api_db_layer.entity;
using smss_api_db_layer.@interface;
using smss_api_service_layer.dto;
using smss_api_service_layer.helper;
using smss_api_service_layer.@interface;
using S = smss_api_db_layer.entity.RegistrationRequestStatuses;

namespace smss_api_service_layer.service
{
    public class SchoolRegistrationRequestService : ISchoolRegistrationRequestService
    {
        private const int MaxPageSize = 100;
        private static readonly TimeSpan StaleClaim = TimeSpan.FromMinutes(5);

        private const string CodeSentMessage = "We have emailed you a 6-digit code.";
        private const string VerifiedMessage = "Your email is confirmed. We will review your request and email you the result.";
        private const string CreatedMessage = "Your school is set up. You can sign in now.";
        private const string AlreadyCreatedMessage = "Your school is already set up. Sign in with the details we emailed you.";
        private const string InvalidRequestMessage = "This request is no longer valid. Please fill in the form again.";
        private const string TooManyCodesMessage = "Too many codes have been requested. Please try again tomorrow.";
        private const string NotSentMessage = "We could not send the code. Please try again in a few minutes.";
        private const string AlreadyRegisteredMessage = "A school with this UDISE code is already registered. Sign in, or contact us if this is a mistake.";
        private const string SchoolContactTakenMessage = "A school with this email or phone number already exists. Sign in, or contact us if this is a mistake.";
        private const string AlreadyWaitingMessage = "A request from this email address is already waiting for review.";

        private readonly ISchoolRegistrationRequestRepository _repo;
        private readonly ISchoolRegistrationRepository _schools;
        private readonly ISchoolRegistrationService _registration;
        private readonly IEmailService _email;
        private readonly IConfiguration _config;
        private readonly ILogger<SchoolRegistrationRequestService> _logger;
        private readonly ITeamNotifier? _team;

        public SchoolRegistrationRequestService(ISchoolRegistrationRequestRepository repo, ISchoolRegistrationRepository schools, ISchoolRegistrationService registration,
            IEmailService email, IConfiguration config, ILogger<SchoolRegistrationRequestService> logger, ITeamNotifier? team = null)
        {
            _repo = repo;
            _schools = schools;
            _registration = registration;
            _email = email;
            _config = config;
            _logger = logger;
            _team = team;
        }

        // appsettings SchoolRegistration:*
        /// <summary>The Privacy Policy states this number, so it is not a setting.</summary>
        public const int RejectedKeepDays = 90;

        private int Setting(string name, int fallback) => int.TryParse(_config[$"SchoolRegistration:{name}"], out var v) && v >= 0 ? v : fallback;
        private int CodeMinutes => Math.Max(1, Setting("CodeExpiryMinutes", 10));
        private int MaxAttempts => Math.Max(1, Setting("MaxCodeAttempts", 5));
        private int CooldownSeconds => Setting("ResendCooldownSeconds", 60);
        private int MaxSendsPerRequest => Math.Max(1, Setting("MaxSendsPerRequest", 3));
        private int MaxCodesPerEmailPerDay => Math.Max(1, Setting("MaxCodesPerEmailPerDay", 5));
        private int MaxCodeEmailsPerDay => Math.Max(1, Setting("MaxCodeEmailsPerDay", 100));
        /// <summary>On: confirming the email creates the school at once. Off: every request waits for the Super Admin.</summary>
        private bool AutoApprove => !bool.TryParse(_config["SchoolRegistration:AutoApprove"], out var on) || on;
        private int UnverifiedKeepHours => Math.Max(24, Setting("UnverifiedKeepHours", 24));   // never below the 24 h window the daily limits are counted over

        private string ServerKey => _config["Jwt:Key"] is { Length: > 0 } k ? k : throw new InvalidOperationException("Jwt:Key is not configured.");

        // ---------------------------------------------------------------- public
        public async Task<ApiResponse<object>> SubmitAsync(PublicSchoolRegistrationRequest request, string? ipAddress, string? userAgent, CancellationToken ct)
        {
            try
            {
                var token = UserActionTokens.NewToken();
                var sent = new RegistrationCodeSentDto { RequestToken = token, ExpiresInMinutes = CodeMinutes, ResendAfterSeconds = CooldownSeconds };

                // Honeypot: only a bot fills it. Answer exactly as for a real submission, store and send nothing.
                if (!string.IsNullOrWhiteSpace(request.Website)) return Result<object>(201, CodeSentMessage, sent);

                var errors = RegistrationRequestRules.CleanAndValidate(request, SchoolClock.Today());
                if (errors.Count > 0) return new ApiResponse<object> { Status = false, StatusCode = 400, Message = "Please correct the highlighted fields.", Data = errors };

                // Nothing here says whether the school or the email is already known: that is only told to someone who has proved the email address.
                var now = DateTime.UtcNow;
                await _repo.DeleteUnverifiedBeforeAsync(now.AddHours(-UnverifiedKeepHours), ct);
                await _repo.DeleteRejectedBeforeAsync(now.AddDays(-RejectedKeepDays), ct);
                var limit = await SendLimitAsync(request.ContactEmail!, now, ct);
                if (limit != null) return limit;

                var tokenHash = UserActionTokens.Hash(token);
                var code = RegistrationRequestRules.NewCode();
                var entity = new TbSchoolRegistrationRequest
                {
                    Status = S.AwaitingCode,
                    SchoolName = request.SchoolName!,
                    SchoolCode = request.SchoolCode!,
                    AcademicStartYear = (short)request.AcademicStartYear!.Value,
                    SchoolMobile = request.SchoolMobile,
                    WhatsAppNumber = PhoneNumbers.WhatsAppFor(request.WhatsAppNumber, request.WhatsAppSameAsMobile, request.SchoolMobile)!,
                    ContactType = request.ContactType!,
                    ContactName = request.ContactName!,
                    ContactEmail = request.ContactEmail!,
                    ContactMobile = request.ContactMobile!,
                    ConsentGiven = true,
                    RequestTokenHash = tokenHash,
                    CodeHash = RegistrationRequestRules.HashCode(ServerKey, tokenHash, code),
                    CodeExpiresAt = now.AddMinutes(CodeMinutes),
                    CodeSends = 1,
                    LastCodeSentAt = now,
                    IpAddress = Truncate(ipAddress, 45),
                    UserAgent = Truncate(userAgent, 500),
                    CreatedAt = now,
                    UpdatedAt = now,
                };
                await _repo.AddAsync(entity, ct);

                if (!await TrySendCodeAsync(entity.ContactEmail, code))
                {
                    await _repo.DeleteAsync(entity.RequestId, CancellationToken.None);
                    return Result<object>(503, NotSentMessage, null);
                }
                return Result<object>(201, CodeSentMessage, sent);
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<object>(ex, "saving a registration request"); }
        }

        public async Task<ApiResponse<object>> VerifyAsync(VerifyRegistrationCodeRequest request, CancellationToken ct)
        {
            try
            {
                var code = request.Code?.Trim();
                if (!UserActionTokens.LooksValid(request.RequestToken)) return Result<object>(400, InvalidRequestMessage, null);
                if (!RegistrationRequestRules.LooksLikeCode(code)) return Result<object>(400, "Enter the 6-digit code from the email.", null);

                var row = await _repo.FindByTokenHashAsync(UserActionTokens.Hash(request.RequestToken!), ct);
                if (row == null) return Result<object>(400, InvalidRequestMessage, null);
                // A double click, or a retry after a lost answer. The password is never repeated: it was emailed
                if (row.Status is S.Pending or S.Approving) return Verified(VerifiedMessage, null);
                if (row.Status == S.Approved) return Verified(AlreadyCreatedMessage, new RegistrationVerifiedDto { SchoolCreated = true });
                if (row.Status != S.AwaitingCode || row.CodeHash == null) return Result<object>(400, InvalidRequestMessage, null);

                var now = DateTime.UtcNow;
                if (row.CodeExpiresAt < now) return Result<object>(400, "This code has expired. Ask for a new one.", null);
                if (!await _repo.TryCountAttemptAsync(row.RequestId, MaxAttempts, ct)) return Result<object>(400, "Too many wrong codes. Ask for a new one.", null);
                if (!RegistrationRequestRules.SameHash(row.CodeHash, RegistrationRequestRules.HashCode(ServerKey, row.RequestTokenHash, code!)))
                    return Result<object>(400, "That code is not right. Check the email and try again.", null);

                // The email is proved: now the duplicates may be told
                if (await _repo.SchoolCodeRegisteredAsync(row.SchoolCode, ct)) return Result<object>(409, AlreadyRegisteredMessage, null);
                if (await _repo.EmailHasWaitingRequestAsync(row.ContactEmail, row.RequestId, ct)) return Result<object>(409, AlreadyWaitingMessage, null);
                var taken = await _schools.GetDuplicateFieldsAsync(null, null, null, null, row.ContactEmail?.Trim(), row.SchoolMobile?.Trim());
                if (taken.Count > 0) return Result<object>(409, SchoolContactTakenMessage, null);

                var marked = await _repo.TryMarkVerifiedAsync(row.RequestId, now, ct);
                if (!marked) return Verified(VerifiedMessage, null);   // another call confirmed it, and it sends the team email

                var created = AutoApprove ? await TryCreateAtOnceAsync(row) : null;
                _team?.Registration(new TeamRegistrationNotice(created != null, row.SchoolName, row.SchoolCode, row.AcademicStartYear, row.SchoolMobile,
                    row.WhatsAppNumber, row.ContactType, row.ContactName, row.ContactEmail!, row.ContactMobile));
                return created == null ? Verified(VerifiedMessage, null) : Verified(CreatedMessage, created);
            }
            catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
            {
                return Result<object>(409, AlreadyWaitingMessage, null);   // two requests of one email were confirmed at the same moment
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<object>(ex, "verifying a registration code"); }
        }

        private static ApiResponse<object> Verified(string message, RegistrationVerifiedDto? data) => Result<object>(200, message, data ?? new RegistrationVerifiedDto());

        // Never fails the verification: whatever goes wrong, the request stays waiting and the Super Admin can approve it
        private async Task<RegistrationVerifiedDto?> TryCreateAtOnceAsync(TbSchoolRegistrationRequest r)
        {
            try
            {
                if (!await _repo.TryClaimAsync(r.RequestId, DateTime.UtcNow, DateTime.UtcNow - StaleClaim, CancellationToken.None)) return null;
                var result = await CreateClaimedSchoolAsync(r, null);
                if (result.Data is SchoolRegistrationResponse s)
                    return new RegistrationVerifiedDto { SchoolCreated = true, LoginId = s.LoginId, TemporaryPassword = s.TemporaryPassword, EmailSent = s.EmailSent };
                _logger.LogWarning("Registration request {RequestId} is left for review: {Reason}", r.RequestId, result.Message);
                return null;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Registration request {RequestId} is left for review: the school could not be created", r.RequestId);
                return null;
            }
        }

        // The caller holds the claim (APPROVING). decidedBy is null when the school is created without review
        private async Task<ApiResponse<object>> CreateClaimedSchoolAsync(TbSchoolRegistrationRequest r, long? decidedBy)
        {
            var done = false;
            try
            {
                var create = ToCreateRequest(r);
                var invalid = FirstInvalid(create);
                if (invalid != null) return Result<object>(400, invalid, null);

                var result = await _registration.RegisterSchoolAsync(create, CancellationToken.None);
                if (!result.Status || result.Data is not SchoolRegistrationResponse registered) return result;

                done = true;   // the school exists: the request must never go back to waiting
                try { await _repo.MarkApprovedAsync(r.RequestId, registered.School.SchoolId, decidedBy, DateTime.UtcNow, CancellationToken.None); }
                catch (Exception ex) { _logger.LogError(ex, "School {SchoolId} was created but registration request {RequestId} could not be marked approved", registered.School.SchoolId, r.RequestId); }
                return result;
            }
            finally
            {
                if (!done) await _repo.ReleaseClaimAsync(r.RequestId, DateTime.UtcNow, CancellationToken.None);
            }
        }

        public async Task<ApiResponse<object>> ResendAsync(ResendRegistrationCodeRequest request, CancellationToken ct)
        {
            try
            {
                if (!UserActionTokens.LooksValid(request.RequestToken)) return Result<object>(400, InvalidRequestMessage, null);
                var row = await _repo.FindByTokenHashAsync(UserActionTokens.Hash(request.RequestToken!), ct);
                if (row == null || row.Status != S.AwaitingCode) return Result<object>(400, InvalidRequestMessage, null);

                var now = DateTime.UtcNow;
                if (row.CodeSends >= MaxSendsPerRequest) return Result<object>(429, "No more codes can be sent for this request. Please fill in the form again later.", null);
                var limit = await SendLimitAsync(row.ContactEmail, now, ct);
                if (limit != null) return limit;

                var code = RegistrationRequestRules.NewCode();
                var replaced = await _repo.TryReplaceCodeAsync(row.RequestId, RegistrationRequestRules.HashCode(ServerKey, row.RequestTokenHash, code),
                    now.AddMinutes(CodeMinutes), now, now.AddSeconds(-CooldownSeconds), MaxSendsPerRequest, ct);
                if (!replaced) return Result<object>(429, "Please wait a minute before asking for another code.", null);
                if (!await TrySendCodeAsync(row.ContactEmail, code)) return Result<object>(503, NotSentMessage, null);

                return Result<object>(200, CodeSentMessage, new RegistrationCodeSentDto { RequestToken = request.RequestToken!, ExpiresInMinutes = CodeMinutes, ResendAfterSeconds = CooldownSeconds });
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<object>(ex, "resending a registration code"); }
        }

        public async Task<ApiResponse<PublicSiteSettingsDto>> GetPublicSettingsAsync(CancellationToken ct)
        {
            try { return Result(200, "Successfully fetched", new PublicSiteSettingsDto { TrialDays = await _schools.GetActiveTrialDaysAsync() }); }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<PublicSiteSettingsDto>(ex, "reading the public site settings"); }
        }

        // Per address and for the whole site: the site-wide cap protects the mailbox the real login emails are sent from
        private async Task<ApiResponse<object>?> SendLimitAsync(string email, DateTime now, CancellationToken ct)
        {
            var since = now.AddHours(-24);
            if (await _repo.CodeSendsForEmailSinceAsync(email, since, ct) >= MaxCodesPerEmailPerDay) return Result<object>(429, TooManyCodesMessage, null);
            if (await _repo.CodeSendsSinceAsync(since, ct) >= MaxCodeEmailsPerDay)
            {
                _logger.LogWarning("The daily limit of registration code emails is reached");
                return Result<object>(429, TooManyCodesMessage, null);
            }
            return null;
        }

        // The code email carries NOTHING the visitor typed, so the form cannot be used to send someone else a message of the sender's choosing
        private async Task<bool> TrySendCodeAsync(string to, string code)
        {
            try
            {
                var (subject, html) = EmailTemplates.RegistrationCode(code, CodeMinutes);
                await _email.SendAsync(to, subject, html);
                return true;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to send a registration code email");
                return false;
            }
        }

        // ---------------------------------------------------------------- Super Admin
        public async Task<ApiResponse<RegistrationRequestListDto>> ListAsync(string? status, string? search, int page, int pageSize, CancellationToken ct)
        {
            try
            {
                status = string.IsNullOrWhiteSpace(status) ? null : status.Trim().ToUpperInvariant();
                if (status != null && status is not (S.Pending or S.Approved or S.Rejected)) return Result<RegistrationRequestListDto>(400, "Unknown request status.", null);
                page = Math.Max(1, page);
                pageSize = Math.Clamp(pageSize, 1, MaxPageSize);
                var (rows, total) = await _repo.ListAsync(status, EnquiryRules.Clean(search), page, pageSize, ct);
                return Result(200, "Successfully fetched", new RegistrationRequestListDto
                {
                    Total = total, Page = page, PageSize = pageSize,
                    Items = rows.Select(r => Fill(new RegistrationRequestListItemDto(), r)).ToList(),
                });
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<RegistrationRequestListDto>(ex, "listing registration requests"); }
        }

        public async Task<ApiResponse<RegistrationRequestSummaryDto>> GetSummaryAsync(CancellationToken ct)
        {
            try { return Result(200, "Successfully fetched", new RegistrationRequestSummaryDto { Pending = await _repo.CountWaitingAsync(ct) }); }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<RegistrationRequestSummaryDto>(ex, "counting registration requests"); }
        }

        public async Task<ApiResponse<RegistrationRequestDetailDto>> GetAsync(long requestId, CancellationToken ct)
        {
            try
            {
                var row = await _repo.GetAsync(requestId, ct);
                if (row == null) return Result<RegistrationRequestDetailDto>(404, "Request not found", null);
                var dto = Fill(new RegistrationRequestDetailDto(), row);
                var r = row.Request;
                dto.AcademicStartYear = r.AcademicStartYear;
                dto.SchoolMobile = r.SchoolMobile;
                dto.WhatsAppNumber = r.WhatsAppNumber;
                dto.ContactType = r.ContactType;
                dto.EmailVerifiedAt = r.EmailVerifiedAt;
                dto.IpAddress = r.IpAddress;
                dto.DecidedAt = r.DecidedAt;
                dto.DecidedBy = row.DecidedBy;
                dto.RejectReason = r.RejectReason;
                dto.CreatedSchoolId = r.CreatedSchoolId;
                return Result(200, "Successfully fetched", dto);
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<RegistrationRequestDetailDto>(ex, "fetching a registration request"); }
        }

        public async Task<ApiResponse<object>> ApproveAsync(long requestId, long userId, CancellationToken ct)
        {
            try
            {
                var row = await _repo.GetAsync(requestId, ct);
                if (row == null) return Result<object>(404, "Request not found", null);
                var r = row.Request;
                if (r.Status == S.Approved) return Result<object>(409, "This request has already been approved.", null);
                if (r.Status == S.Rejected) return Result<object>(409, "This request has already been rejected.", null);

                var now = DateTime.UtcNow;
                var interrupted = r.Status == S.Approving;
                if (!await _repo.TryClaimAsync(requestId, now, now - StaleClaim, ct)) return Result<object>(409, "This request is being approved or has just been decided. Reload the list.", null);

                // From here on the work is finished even if the browser goes away
                if (interrupted && await _repo.FindSchoolByCodeAndContactAsync(r.SchoolCode, r.ContactEmail, CancellationToken.None) is { } existing)
                {
                    await _repo.MarkApprovedAsync(requestId, existing, userId, DateTime.UtcNow, CancellationToken.None);
                    return Result<object>(200, $"The school had already been created ({existing}). Reset its password if the login email did not arrive.", null);
                }
                return await CreateClaimedSchoolAsync(r, userId);
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<object>(ex, "approving a registration request"); }
        }

        public async Task<ApiResponse<RegistrationRejectedDto>> RejectAsync(long requestId, long userId, RejectRegistrationRequest request, CancellationToken ct)
        {
            try
            {
                var reason = EnquiryRules.Clean(request?.Reason, keepLineBreaks: true);
                if (reason?.Length > RegistrationRequestRules.MaxRejectReason)
                    return Result<RegistrationRejectedDto>(400, $"The reason can be at most {RegistrationRequestRules.MaxRejectReason} characters.", null);

                var row = await _repo.GetAsync(requestId, ct);
                if (row == null) return Result<RegistrationRejectedDto>(404, "Request not found", null);

                var now = DateTime.UtcNow;
                if (!await _repo.TryRejectAsync(requestId, reason, userId, now, now - StaleClaim, ct))
                    return Result<RegistrationRejectedDto>(409, "This request is being approved or has already been decided. Reload the list.", null);

                var sent = false;
                try
                {
                    var (subject, html) = EmailTemplates.RegistrationRejected(row.Request.SchoolName, reason);
                    await _email.SendAsync(row.Request.ContactEmail, subject, html);
                    sent = true;
                }
                catch (Exception ex) { _logger.LogWarning(ex, "Failed to send the rejection email of registration request {RequestId}", requestId); }

                return Result(200, sent ? "Request rejected and the applicant has been emailed." : "Request rejected, but the email to the applicant could not be sent.",
                    new RegistrationRejectedDto { EmailSent = sent });
            }
            catch (Exception ex) when (ex is not OperationCanceledException) { return Error<RegistrationRejectedDto>(ex, "rejecting a registration request"); }
        }

        // The verified contact is the school's primary contact, so the existing registration emails the login details to that address
        private static CreateSchoolRequest ToCreateRequest(TbSchoolRegistrationRequest r) => new()
        {
            SchoolName = r.SchoolName,
            SchoolCode = r.SchoolCode,
            CurrentAcademicYear = new CurrentAcademicYearRequest { StartYear = r.AcademicStartYear },
            MobileNumber = r.SchoolMobile,
            WhatsAppNumber = r.WhatsAppNumber,
            Contacts = new List<SchoolContactRequest>
            {
                new() { ContactType = r.ContactType, ContactName = r.ContactName, Email = r.ContactEmail, MobileNumber = r.ContactMobile, IsPrimary = true },
            },
        };

        // The registration service relies on the controller's model validation, which this path does not pass through: run the same rules here
        private static string? FirstInvalid(CreateSchoolRequest create)
        {
            var results = new List<ValidationResult>();
            Validator.TryValidateObject(create, new ValidationContext(create), results, validateAllProperties: true);
            foreach (var c in create.Contacts) Validator.TryValidateObject(c, new ValidationContext(c), results, validateAllProperties: true);
            return results.Count == 0 ? null : results[0].ErrorMessage;
        }

        private static T Fill<T>(T dto, RegistrationRequestRow row) where T : RegistrationRequestListItemDto
        {
            var r = row.Request;
            dto.RequestId = r.RequestId;
            dto.Status = r.Status == S.Approving ? S.Pending : r.Status;
            dto.SchoolName = r.SchoolName;
            dto.SchoolCode = r.SchoolCode;
            dto.ContactName = r.ContactName;
            dto.ContactEmail = r.ContactEmail;
            dto.ContactMobile = r.ContactMobile;
            dto.CreatedAt = r.CreatedAt;
            if (dto.Status == S.Pending)   // a decided request has nothing left to check
            {
                if (row.SchoolCodeRegistered) dto.Warnings.Add("A school with this UDISE code is already registered.");
                if (row.OtherRequestSameCode) dto.Warnings.Add("Another waiting request has the same UDISE code.");
                if (row.EmailUsedBySchool) dto.Warnings.Add("This email address is already on a registered school.");
                if (row.MobileUsedBySchool) dto.Warnings.Add("This mobile number is already on a registered school.");
            }
            return dto;
        }

        private static string? Truncate(string? s, int max) => s == null ? null : s.Length <= max ? s : s[..max];

        private static ApiResponse<T> Result<T>(int code, string message, T? data) =>
            new() { Status = code < 400, StatusCode = code, Message = message, Data = data };

        private ApiResponse<T> Error<T>(Exception ex, string action)
        {
            _logger.LogError(ex, "Error while {Action}", action);
            return Result<T>(500, "Something went wrong. Please try again later.", default);
        }
    }
}
