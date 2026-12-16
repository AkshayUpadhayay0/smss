namespace smss_api_service_layer.dto
{
    /// <summary>The public "Register free" form: only what the school registration itself requires, plus consent and the honeypot. Validated by RegistrationRequestRules.</summary>
    public class PublicSchoolRegistrationRequest
    {
        public string? SchoolName { get; set; }
        /// <summary>The 11-digit UDISE code.</summary>
        public string? SchoolCode { get; set; }
        public int? AcademicStartYear { get; set; }
        /// <summary>Needed only when <see cref="WhatsAppSameAsMobile"/> is ticked.</summary>
        public string? SchoolMobile { get; set; }
        public string? WhatsAppNumber { get; set; }
        public bool WhatsAppSameAsMobile { get; set; }
        public string? ContactType { get; set; }
        public string? ContactName { get; set; }
        public string? ContactEmail { get; set; }
        public string? ContactMobile { get; set; }
        public bool Consent { get; set; }
        /// <summary>Honeypot: hidden from people. Anything in it means a bot.</summary>
        public string? Website { get; set; }
    }

    public class VerifyRegistrationCodeRequest
    {
        public string? RequestToken { get; set; }
        public string? Code { get; set; }
    }

    public class ResendRegistrationCodeRequest
    {
        public string? RequestToken { get; set; }
    }

    public class RegistrationCodeSentDto
    {
        /// <summary>The key to this one request, for the verify and resend calls. It is not a sign-in.</summary>
        public string RequestToken { get; set; } = null!;
        public int ExpiresInMinutes { get; set; }
        public int ResendAfterSeconds { get; set; }
    }

    /// <summary>The answer to a right code. The login details are sent only by the call that created the school.</summary>
    public class RegistrationVerifiedDto
    {
        /// <summary>False: the request waits for review.</summary>
        public bool SchoolCreated { get; set; }
        public string? LoginId { get; set; }
        public string? TemporaryPassword { get; set; }
        public bool EmailSent { get; set; }
    }

    public class RejectRegistrationRequest
    {
        /// <summary>Optional. EMAILED TO THE APPLICANT as written.</summary>
        public string? Reason { get; set; }
    }

    public class RegistrationRejectedDto
    {
        public bool EmailSent { get; set; }
    }

    public class RegistrationRequestListItemDto
    {
        public long RequestId { get; set; }
        public string Status { get; set; } = null!;
        public string SchoolName { get; set; } = null!;
        public string SchoolCode { get; set; } = null!;
        public string ContactName { get; set; } = null!;
        public string ContactEmail { get; set; } = null!;
        public string ContactMobile { get; set; } = null!;
        public DateTime CreatedAt { get; set; }
        /// <summary>What to check before approving, in plain words.</summary>
        public List<string> Warnings { get; set; } = new();
    }

    public class RegistrationRequestDetailDto : RegistrationRequestListItemDto
    {
        public int AcademicStartYear { get; set; }
        public string? SchoolMobile { get; set; }
        public string WhatsAppNumber { get; set; } = null!;
        public string ContactType { get; set; } = null!;
        public DateTime? EmailVerifiedAt { get; set; }
        public string? IpAddress { get; set; }
        public DateTime? DecidedAt { get; set; }
        public string? DecidedBy { get; set; }
        public string? RejectReason { get; set; }
        public string? CreatedSchoolId { get; set; }
    }

    public class RegistrationRequestListDto
    {
        public List<RegistrationRequestListItemDto> Items { get; set; } = new();
        public int Total { get; set; }
        public int Page { get; set; }
        public int PageSize { get; set; }
    }

    public class RegistrationRequestSummaryDto
    {
        public int Pending { get; set; }
    }

    /// <summary>What the public pages need to know that is configured, not written into the website.</summary>
    public class PublicSiteSettingsDto
    {
        /// <summary>The free trial's length from the Active pricing row; null when there is none (the page then names no number).</summary>
        public int? TrialDays { get; set; }
    }

    /// <summary>One marker of the public map. Deliberately nothing but the position.</summary>
    public class SchoolMapPointDto
    {
        public decimal Latitude { get; set; }
        public decimal Longitude { get; set; }
    }
}
