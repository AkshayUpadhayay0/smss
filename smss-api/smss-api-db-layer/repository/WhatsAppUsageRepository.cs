using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using smss_api_db_layer.context;
using smss_api_db_layer.@interface;

namespace smss_api_db_layer.repository
{
    public class WhatsAppUsageRepository : IWhatsAppUsageRepository
    {
        private readonly dbContext _db;
        public WhatsAppUsageRepository(dbContext db) => _db = db;

        public Task<bool> SchoolExistsAsync(string schoolId, CancellationToken ct) => _db.Schools.AsNoTracking().AnyAsync(s => s.SchoolId == schoolId, ct);

        public Task<List<WhatsAppUsageRow>> CountAsync(string schoolId, DateTime thisMonthUtc, DateTime lastMonthUtc, CancellationToken ct) =>
            _db.Database.SqlQueryRaw<WhatsAppUsageRow>(@"
SELECT d.purpose AS ""Purpose"",
       CASE WHEN d.created_at >= @this THEN 0 WHEN d.created_at >= @last THEN 1 ELSE 2 END AS ""Bucket"",
       count(*) FILTER (WHERE d.status IN ('SENT', 'DELIVERED', 'READ'))::int AS ""Sent"",
       count(*) FILTER (WHERE d.status IN ('DELIVERED', 'READ'))::int AS ""Delivered"",
       count(*) FILTER (WHERE d.status = 'READ')::int AS ""Read"",
       count(*) FILTER (WHERE d.status = 'FAILED')::int AS ""Failed""
  FROM public.tb_message_deliveries d
 WHERE d.school_id = @school AND d.channel = 'WHATSAPP'
   AND NOT EXISTS (SELECT 1 FROM public.tb_message_deliveries r
                    WHERE r.school_id = @school AND r.channel = 'WHATSAPP' AND r.resend_of_delivery_id = d.delivery_id)
 GROUP BY 1, 2",
                new NpgsqlParameter("school", NpgsqlDbType.Varchar) { Value = schoolId },
                new NpgsqlParameter("this", NpgsqlDbType.TimestampTz) { Value = thisMonthUtc },
                new NpgsqlParameter("last", NpgsqlDbType.TimestampTz) { Value = lastMonthUtc }).ToListAsync(ct);
    }
}
