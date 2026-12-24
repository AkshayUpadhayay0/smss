namespace smss_api_service_layer.dto
{
    /// <summary>
    /// How many WhatsApp messages a school's notices used. Counts only: it deliberately has no number, name or message text. One MESSAGE is counted once, by its latest attempt (a retry points at the attempt before it).
    /// Sent = SENT, DELIVERED or READ; Delivered includes READ; Failed = FAILED; LOGGED (nothing left the server) and SKIPPED count as neither.
    /// </summary>
    public class WhatsAppUsageDto
    {
        /// <summary>False when WhatsApp sending is switched off on this server (the log-only sender is in use): new messages then add nothing to the counts.</summary>
        public bool SendingEnabled { get; set; }
        /// <summary>The first day of the current India calendar month.</summary>
        public DateOnly ThisMonthStart { get; set; }
        public DateOnly LastMonthStart { get; set; }
        public WhatsAppUsagePeriodDto ThisMonth { get; set; } = new();
        public WhatsAppUsagePeriodDto LastMonth { get; set; } = new();
        public WhatsAppUsagePeriodDto AllTime { get; set; } = new();
    }

    public class WhatsAppUsageCountsDto
    {
        public int Sent { get; set; }
        public int Delivered { get; set; }
        public int Read { get; set; }
        public int Failed { get; set; }
    }

    public class WhatsAppUsagePeriodDto : WhatsAppUsageCountsDto
    {
        /// <summary>Only purposes with at least one sent or failed message, by code (the client owns the labels). Most sent first.</summary>
        public List<WhatsAppUsagePurposeDto> ByPurpose { get; set; } = new();
    }

    public class WhatsAppUsagePurposeDto : WhatsAppUsageCountsDto
    {
        public string Purpose { get; set; } = null!;
    }
}
