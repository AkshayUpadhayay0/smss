namespace smss_api_service_layer.dto
{
    /// <summary>One channel's outcome. Status is QUEUED / SKIPPED / FAILED for WhatsApp and SENT / SKIPPED / FAILED for email; Code says why when it is not a success (NO_NUMBER, NO_EMAIL, ...).</summary>
    public class WelcomeChannelResultDto
    {
        public string Status { get; set; } = null!;
        public string? Code { get; set; }
    }

    /// <summary>The answer to a resend. It NEVER holds the password: that goes only to the school's email.</summary>
    public class SchoolWelcomeResendResultDto
    {
        public string SchoolId { get; set; } = null!;
        public WelcomeChannelResultDto WhatsApp { get; set; } = null!;
        public WelcomeChannelResultDto Email { get; set; } = null!;
        public int ResendsLeftIn24Hours { get; set; }
    }

    /// <summary>What the confirmation dialog shows before anything is sent: where the welcome would go, masked.</summary>
    public class SchoolWelcomePreviewDto
    {
        public string SchoolId { get; set; } = null!;
        public string SchoolName { get; set; } = null!;
        public string? MaskedEmail { get; set; }
        public string? MaskedWhatsApp { get; set; }
        public int ResendsLeftIn24Hours { get; set; }
        public int MaxResendsPer24Hours { get; set; }
    }
}
