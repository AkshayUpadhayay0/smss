namespace smss_api_service_layer.helper
{
    /// <summary>
    /// WhatsApp settings (section "WhatsApp"). EVERY secret is read only from user-secrets / environment variables and is empty in the committed appsettings.json (the tracked-config test fails the build otherwise):
    /// AccessToken, AppSecret and WebhookVerifyToken are never logged and never stored. Everything is OFF by default: with Enabled false (or Sender "Log", or no token / phone number id) the log-only sender is used and
    /// nothing leaves the server. The template names are settings so a template renamed in Meta is a configuration change.
    /// </summary>
    public class WhatsAppOptions
    {
        public const string Section = "WhatsApp";

        /// <summary>The master switch. Off = nothing is ever sent to Meta and the webhook answers 404.</summary>
        public bool Enabled { get; set; }
        /// <summary>"Log" (default: writes a delivery row, sends nothing) or "Cloud" (the Meta WhatsApp Cloud API; needs Enabled, AccessToken and PhoneNumberId).</summary>
        public string Sender { get; set; } = "Log";
        public string? AccessToken { get; set; }
        /// <summary>The platform's default sender (Meta phone number id); a school's own number is used only once its sender status is ACTIVE.</summary>
        public string? PhoneNumberId { get; set; }
        public string? BusinessAccountId { get; set; }
        public string ApiVersion { get; set; } = "v21.0";
        public string BaseUrl { get; set; } = "https://graph.facebook.com";
        /// <summary>The webhook's signature secret (X-Hub-Signature-256). Without it the webhook is disabled.</summary>
        public string? AppSecret { get; set; }
        public string? WebhookVerifyToken { get; set; }
        public string Language { get; set; } = "en";
        public int TimeoutSeconds { get; set; } = 15;

        public string TemplateParentAccountReady { get; set; } = ParentTemplateCodes.AccountReady;
        public string TemplateParentChildAdded { get; set; } = ParentTemplateCodes.ChildAdded;
        public string TemplateParentLoginHelp { get; set; } = ParentTemplateCodes.LoginHelp;
        public string TemplateParentStudentLoginReady { get; set; } = ParentTemplateCodes.StudentLoginReady;
        public string TemplateSchoolRegistered { get; set; } = ParentTemplateCodes.SchoolWelcome;
        public string TemplateStudentReady { get; set; } = ParentTemplateCodes.StudentReady;
        public string TemplateParentStudentAbsent { get; set; } = ParentTemplateCodes.StudentAbsent;
        public string TemplateParentFeeDue { get; set; } = ParentTemplateCodes.FeeDue;

        public bool IsCloudSender => Enabled && string.Equals(Sender, "Cloud", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(AccessToken) && !string.IsNullOrWhiteSpace(PhoneNumberId);
        public bool WebhookEnabled => Enabled && !string.IsNullOrWhiteSpace(AppSecret);

        /// <summary>The template name Meta knows for one of our template codes (the code itself when no override is set).</summary>
        public string MetaNameOf(string code) => code switch
        {
            ParentTemplateCodes.AccountReady => Pick(TemplateParentAccountReady, code),
            ParentTemplateCodes.ChildAdded => Pick(TemplateParentChildAdded, code),
            ParentTemplateCodes.LoginHelp => Pick(TemplateParentLoginHelp, code),
            ParentTemplateCodes.StudentLoginReady => Pick(TemplateParentStudentLoginReady, code),
            ParentTemplateCodes.SchoolWelcome => Pick(TemplateSchoolRegistered, code),
            ParentTemplateCodes.StudentReady => Pick(TemplateStudentReady, code),
            ParentTemplateCodes.StudentAbsent => Pick(TemplateParentStudentAbsent, code),
            ParentTemplateCodes.FeeDue => Pick(TemplateParentFeeDue, code),
            _ => code,
        };
        private static string Pick(string? configured, string code) => string.IsNullOrWhiteSpace(configured) ? code : configured.Trim();
    }

    /// <summary>The ParentAccounts settings (section "ParentAccounts"): link lifetimes, the resend limit and where the links point.</summary>
    public class ParentAccountsOptions
    {
        public const string Section = "ParentAccounts";
        public int SetPasswordLinkHours { get; set; } = 72;
        public int ResetLinkMinutes { get; set; } = 60;
        public int ResendLimitPer24Hours { get; set; } = 3;
        /// <summary>The website's address the links in the messages point at (for example https://smss-erp.digital). Empty by default; the parent-account features refuse to build a link without it.</summary>
        public string? WebBaseUrl { get; set; }
        /// <summary>
        /// Which channels carry which kind of message, by purpose (SET_PASSWORD, RESET_PASSWORD, CHILD_ADDED, STUDENT_LOGIN): "WHATSAPP", "EMAIL" or "WHATSAPP,EMAIL". A purpose that is not listed uses both. So a
        /// template Meta rejected or re-categorised is switched off for ONE purpose by configuration (for example ParentAccounts__Channels__RESET_PASSWORD=EMAIL), with no code change.
        /// </summary>
        public Dictionary<string, string> Channels { get; set; } = new(StringComparer.OrdinalIgnoreCase);

        public bool ChannelAllowed(string purpose, string channel)
        {
            if (!Channels.TryGetValue(purpose, out var list) || string.IsNullOrWhiteSpace(list)) return true;
            return list.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Contains(channel, StringComparer.OrdinalIgnoreCase);
        }

        /// <summary>The most links a guardian can be sent per purpose in 24 hours: the first one plus ResendLimitPer24Hours resends.</summary>
        public int MaxLinksPer24Hours => Math.Max(1, ResendLimitPer24Hours) + 1;
    }

    /// <summary>
    /// The ParentNotices settings (section "ParentNotices"): the automatic WhatsApp notices to a student's PRIMARY guardian (absence today, fee due this month). EVERYTHING is off by default: the global switch
    /// <see cref="Enabled"/> is false, and every school must also switch each notice on itself (School Admin, notification settings). WhatsApp:Enabled / Sender still decide whether anything leaves the server.
    /// </summary>
    public class ParentNoticesOptions
    {
        public const string Section = "ParentNotices";
        /// <summary>The global switch. False = the job does nothing at all, whatever a school has chosen.</summary>
        public bool Enabled { get; set; }
        /// <summary>How often the job looks for work. A school's send time is a time of day; this is only how late after it a message can be.</summary>
        public int TickMinutes { get; set; } = 5;
        /// <summary>How many times one message is tried (the first send plus retries after a FAILED delivery).</summary>
        public int MaxAttempts { get; set; } = 3;
        /// <summary>The most messages one school gets handled in one tick; the rest follow at the next tick (keeps one big school from holding the job).</summary>
        public int MaxPerSchoolPerTick { get; set; } = 500;

        public int SafeTickMinutes => Math.Clamp(TickMinutes, 1, 60);
        public short SafeMaxAttempts => (short)Math.Clamp(MaxAttempts, 1, 10);
        public int SafeMaxPerSchoolPerTick => Math.Clamp(MaxPerSchoolPerTick, 1, 5000);
    }
}
