namespace smss_api_db_layer.@interface
{
    /// <summary>One school's WhatsApp messages of one purpose in one bucket: 0 = this month, 1 = last month, 2 = earlier. Counts only.</summary>
    public class WhatsAppUsageRow
    {
        public string Purpose { get; set; } = null!;
        public int Bucket { get; set; }
        public int Sent { get; set; }
        public int Delivered { get; set; }
        public int Read { get; set; }
        public int Failed { get; set; }
    }

    public interface IWhatsAppUsageRepository
    {
        Task<bool> SchoolExistsAsync(string schoolId, CancellationToken ct);

        /// <summary>
        /// The school's WhatsApp delivery rows that no later attempt points at (so one per message), grouped by purpose and bucket. A row created on or after <paramref name="thisMonthUtc"/> is this month,
        /// else on or after <paramref name="lastMonthUtc"/> last month.
        /// </summary>
        Task<List<WhatsAppUsageRow>> CountAsync(string schoolId, DateTime thisMonthUtc, DateTime lastMonthUtc, CancellationToken ct);
    }
}
